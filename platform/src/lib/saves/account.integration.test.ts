import {afterAll,beforeAll,beforeEach,expect,it,vi} from "vitest";
import {MongoMemoryServer} from "mongodb-memory-server";
import mongoose from "mongoose";
import {createHash} from "node:crypto";
import {MB} from "./allowance";
import {finishSave,reserveSave,saveInfo,setSync} from "./account";
import {accountFiles,deleteSnapshot,listRemoteSnapshots,presignUpload,saveKey} from "./storage";

vi.mock("@/lib/db",()=>({default:async()=>mongoose}));
vi.mock("@/lib/multiPass/store",()=>({membership:async()=>({active:false})}));
vi.mock("./storage",async source=>({
  ...await source<typeof import("./storage")>(),
  accountFiles:vi.fn(async()=>[]),listRemoteSnapshots:vi.fn(async()=>[]),
  presignUpload:vi.fn(async()=>"https://storage.invalid/example"),deleteSnapshot:vi.fn()
}));

let mongo:MongoMemoryServer;
const base={userId:"sample",gameSlug:"game",editionSlug:"official"};
beforeAll(async()=>{
 mongo=await MongoMemoryServer.create();
 await mongoose.connect(mongo.getUri(),{dbName:"isolated-save-tests"});
},120000);
beforeEach(async()=>{
 vi.clearAllMocks();
 await mongoose.connection.collection("cloudsaveaccounts").deleteMany({});
 vi.mocked(accountFiles).mockResolvedValue([]);
 vi.mocked(listRemoteSnapshots).mockResolvedValue([]);
});
afterAll(async()=>{await mongoose.disconnect();await mongo?.stop()});

it("defaults to on, keeps each edition and owner independent and also covers Steam subfolders",async()=>{
 const edition={...base,editionSlug:"community"};
 const steam={...base,editionSlug:"steam-1-2-"+createHash("sha256").update("official").digest("hex").slice(0,20)};
 expect((await saveInfo(base)).enabled).toBe(true);
 await setSync(base,false);
 expect((await saveInfo(steam)).enabled).toBe(false);
 const world={...base,editionSlug:"world-"+createHash("sha256").update("official").digest("hex").slice(0,24)+"-1"};
 expect((await saveInfo(world)).enabled).toBe(false);
 expect((await saveInfo(edition)).enabled).toBe(true);
 expect((await saveInfo({...base,userId:"another"})).enabled).toBe(true);
 expect((await reserveSave(steam,{snapshotId:"x",bytes:1})).status).toBe(403);
 expect(presignUpload).not.toHaveBeenCalled();
 await setSync(steam,true);
 expect((await saveInfo(base)).enabled).toBe(true);
});

it("two simultaneous devices cannot use the same free space",async()=>{
 const attempts=await Promise.all(["a","b"].map(gameSlug=>reserveSave({...base,gameSlug},{snapshotId:"x",bytes:51*MB})));
 expect(attempts.map(r=>r.status).sort()).toEqual([200,413]);
 expect(presignUpload).toHaveBeenCalledTimes(1);
 expect((await reserveSave(base,{snapshotId:"x",bytes:49*MB})).status).toBe(200);
});

it("keeps the last good copy through an interrupted replacement and confirms only matching bytes",async()=>{
 const previous={snapshotId:"old",key:saveKey({...base,snapshotId:"old"}),bytes:90*MB,uploadedAt:"2026-01-01"};
 const next={snapshotId:"new",key:saveKey({...base,snapshotId:"new"}),bytes:95*MB,uploadedAt:"2026-01-02"};
 vi.mocked(accountFiles).mockResolvedValue([previous]);
 vi.mocked(listRemoteSnapshots).mockResolvedValue([previous]);
 expect((await reserveSave(base,{...next,expectedSnapshotId:null})).status).toBe(409);
 expect((await reserveSave(base,next)).status).toBe(200);
 expect(await finishSave(base,next.snapshotId)).toBe(false);
 vi.mocked(listRemoteSnapshots).mockResolvedValue([{...next,bytes:4},previous]);
 expect(await finishSave(base,next.snapshotId)).toBe(false);
 expect(deleteSnapshot).not.toHaveBeenCalled();
 vi.mocked(listRemoteSnapshots).mockResolvedValue([next,previous]);
 expect(await finishSave(base,next.snapshotId)).toBe(true);
 expect(deleteSnapshot).toHaveBeenCalledExactlyOnceWith(previous.key);
});

it("releases the reservation if storage cannot issue an upload link",async()=>{
 vi.mocked(presignUpload).mockRejectedValueOnce(Error("offline"));
 const body={snapshotId:"next",bytes:100*MB};
 await expect(reserveSave(base,body)).rejects.toThrow("offline");
 expect((await reserveSave(base,body)).status).toBe(200);
});
