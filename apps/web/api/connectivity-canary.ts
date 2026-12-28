// Standalone Vercel function: no source imports outside the app.
const endpoints = [
  {name: "cm", url: "https://mcp.nseindia.in/cmmkt/mcp"},
  {name: "bhavcopy", url: "https://mcp.nseindia.in/bhavcopy/cm/mcp"},
] as const;
type Endpoint = typeof endpoints[number];
type Observation = {status:"rights-unverified"|"unsupported"|"stale"|"fresh"|"invalid";detail:string;asOf?:string;cacheUpdatedAt?:string;symbol?:string};
type Discovery = {endpoint: Endpoint["name"]; discovery: {status:"available"|"unavailable";toolCount:number;latencyMs:number;detail?:string}; observation:Observation};

async function rpcResponse(response:Response):Promise<Record<string,unknown>> {
  const media=response.headers.get("Content-Type")?.split(";")[0].trim();
  if(!response.ok || !response.body || (media!=="application/json" && media!=="text/event-stream")) throw new Error(response.ok?"invalid_response":`http_${response.status}`);
  const reader=response.body.getReader(), decoder=new TextDecoder();
  let body="", bytes=0;
  try {
    while(true){
      const chunk=await reader.read();
      if(chunk.done) break;
      bytes+=chunk.value.byteLength;
      if(bytes>1_048_576) throw new Error("oversized_response");
      body+=decoder.decode(chunk.value,{stream:true});
      if(media==="text/event-stream"){
        const events=body.split(/\r?\n\r?\n/);
        for(const event of events.slice(0,-1)){
          const data=event.split(/\r?\n/).filter(line=>line.startsWith("data:")).map(line=>line.slice(5).trimStart()).join("\n");
          if(data){
            const parsed=JSON.parse(data);
            if(parsed?.jsonrpc==="2.0" && "id" in parsed) return parsed;
          }
        }
        body=events.at(-1)!;
      }
    }
    if(media==="application/json") return JSON.parse(body+decoder.decode());
    throw new Error("incomplete_sse");
  } finally {void reader.cancel().catch(()=>{});}
}

export async function discoverEndpoint(endpoint:Endpoint, fetcher:typeof fetch=fetch, clock:()=>number=Date.now, observe=false):Promise<Discovery> {
  const start=clock(), signal=AbortSignal.timeout(2500);
  const headers=new Headers({Accept:"application/json, text/event-stream","Content-Type":"application/json"});
  let nextId=0;
  async function call(method:string,params?:Record<string,unknown>){
    const id=++nextId;
    const response=await fetcher(endpoint.url,{method:"POST",redirect:"error",headers,signal,body:JSON.stringify({jsonrpc:"2.0",id,method,params})});
    const payload=await rpcResponse(response);
    if(payload.jsonrpc!=="2.0" || payload.id!==id || !payload.result || payload.error) throw new Error("invalid_rpc");
    return {result:payload.result as Record<string,unknown>,response};
  }
  let observation:Observation={status:endpoint.name==="cm"?"rights-unverified":"unsupported",detail:"No observation attempted"};
  try{
    const init=await call("initialize",{protocolVersion:"2025-11-25",capabilities:{},clientInfo:{name:"nse-research-canary",version:"0.1.0"}});
    const version=init.result.protocolVersion;
    if(typeof version!=="string" || !["2025-11-25","2025-06-18","2025-03-26"].includes(version) ||
      typeof (init.result.serverInfo as Record<string,unknown>|undefined)?.name!=="string") throw new Error("invalid_negotiation");
    headers.set("MCP-Protocol-Version",version);
    const session=init.response.headers.get("Mcp-Session-Id");
    if(session) headers.set("Mcp-Session-Id",session);
    const notification=await fetcher(endpoint.url,{method:"POST",redirect:"error",headers,signal,body:JSON.stringify({jsonrpc:"2.0",method:"notifications/initialized"})});
    void notification.body?.cancel().catch(()=>{});
    if(notification.status!==202) throw new Error("invalid_notification");
    const catalog=await call("tools/list");
    const tools=catalog.result.tools;
    if(!Array.isArray(tools) || !tools.length || tools.some(tool=>typeof tool?.name!=="string")) throw new Error("invalid_catalog");
    if(observe && endpoint.name==="cm") {
      // One private, manual informational probe. No prices or raw payloads leave this function.
      // Source review: NSE MCP page and terms, reviewed 2026-12-20.
      // Public display/storage and scheduled collection remain denied.
      try {
      if(!tools.some(tool=>tool.name==="cm_get_stock_quote")) throw new Error("missing_quote_tool");
      const quote=await call("tools/call",{name:"cm_get_stock_quote",arguments:{symbol:"RELIANCE"}});
      const block=Array.isArray(quote.result.content)?quote.result.content[0]:undefined;
      const payload=quote.result.structuredContent ?? (block?.type==="text" && typeof block.text==="string"?JSON.parse(block.text):undefined);
      const data=payload as Record<string,unknown>|undefined;
      const stock=data?.stock as Record<string,unknown>|undefined;
      const cache=Date.parse(String(data?.updatedAt));
      const sourceTime=stock?.latestTimestamp;
      const exchangeTime=typeof sourceTime==="string" && /^\d{4}-\d\d-\d\d \d\d:\d\d:\d\d$/.test(sourceTime)
        ? Date.parse(sourceTime.replace(" ","T")+"+05:30") : NaN;
      if(stock?.symbol!=="RELIANCE" || stock.series!=="EQ" || typeof stock.lastTradedPrice!=="number"
        || !Number.isFinite(stock.lastTradedPrice) || stock.lastTradedPrice<=0 || !Number.isFinite(exchangeTime)
        || !Number.isFinite(cache) || exchangeTime>cache || exchangeTime>clock()) {
        observation={status:"invalid",detail:"Quote identity or source timestamps invalid"};
      } else {
        observation={status:clock()-exchangeTime>15*60_000?"stale":"fresh",detail:"Exchange timestamp validated; price withheld",
          asOf:new Date(exchangeTime).toISOString(),cacheUpdatedAt:new Date(cache).toISOString(),symbol:"RELIANCE"};
      }
      } catch { observation={status:"invalid",detail:"Quote protocol or schema validation failed"}; }
    }
    return {endpoint:endpoint.name,discovery:{status:"available",toolCount:tools.length,latencyMs:Math.max(0,clock()-start)},observation};
  }catch(error){
    const detail=signal.aborted?"timeout":error instanceof Error && /^http_\d+$/.test(error.message)?error.message:"connection_or_protocol_failure";
    return {endpoint:endpoint.name,discovery:{status:"unavailable",toolCount:0,latencyMs:Math.max(0,clock()-start),detail},observation};
  }
}

export async function handleCanaryRequest(request:Request, env:Record<string,string|undefined>, probe:typeof discoverEndpoint=discoverEndpoint):Promise<Response>{
  const headers={"Cache-Control":"no-store"};
  if(env.VERCEL_ENV!=="preview" || env.CANARY_ENABLED!=="1") return Response.json({status:"disabled"},{status:404,headers});
  if(request.method!=="GET" || new URL(request.url).pathname!=="/api/connectivity-canary") return Response.json({status:"not_found"},{status:404,headers});
  const observe=env.CANARY_OBSERVE_ENABLED==="1" && new URL(request.url).searchParams.get("observe")==="1";
  const results=await Promise.all(endpoints.map(endpoint=>probe(endpoint,fetch,Date.now,observe)));
  return Response.json({runtime:"vercel-preview",revision:env.VERCEL_GIT_COMMIT_SHA??"unknown",checkedAt:new Date().toISOString(),endpoints:results},
    {status:results.every(result=>result.discovery.status==="available")?200:503,headers});
}
export default {fetch(request:Request){return handleCanaryRequest(request,process.env);}};
