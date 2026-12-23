import type {OwnedStoreGame} from "../../src/lib/ownedStoreGames";
export function storeProductIds(game:OwnedStoreGame):string[];
export function ownedStoreKey(store:string):string;
export function ownedStoreSlug(game:OwnedStoreGame):string;
export function ownedStoreActions(game:Pick<OwnedStoreGame,"store"|"id"|"playniteId"|"epicArtifact">):[string,string][];
export function uniqueOwnedStoreGames(libraries:{games?:OwnedStoreGame[]}[]):OwnedStoreGame[];
export function connectedStoreIndex(rows:{slug:string;sources?:string[];steamAppId?:string|number}[]):(game:OwnedStoreGame)=>string;
