import test from "node:test";
import assert from "node:assert/strict";
import {randomBytes} from "node:crypto";
import {decodeKeychainResponse,MacKeychainProvider} from "../src/keychain.ts";

test("Keychain bridge accepts only canonical 256-bit keys",()=>{
  const key=randomBytes(32);
  assert.deepEqual(decodeKeychainResponse(key.toString("base64")+"\n"),key);
  for (const invalid of ["",randomBytes(16).toString("base64"),"a".repeat(44),
    key.toString("base64").replace(/.$/,"!"),key.toString("base64")+"other"])
    assert.throws(()=>decodeKeychainResponse(invalid),/Invalid Keychain/);
});

test("Keychain bridge rejects relative helper paths",()=>{
  assert.throws(()=>new MacKeychainProvider("./portfolio-keychain"),/absolute/);
});
