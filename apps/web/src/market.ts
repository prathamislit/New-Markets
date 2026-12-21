export function breadth(rows: readonly {change:number}[]) {
  const up = rows.filter(row=>row.change>0).length;
  const down = rows.filter(row=>row.change<0).length;
  const unchanged = rows.filter(row=>row.change===0).length;
  return {up, down, unchanged};
}

export function legendClass({volume, change}:{volume:number;change:number}, byVolume:boolean) {
  const index = byVolume ? Math.floor(volume)-3 : 2+Math.trunc(change);
  return (byVolume?"vol":"day")+Math.max(0,Math.min(4,index));
}
