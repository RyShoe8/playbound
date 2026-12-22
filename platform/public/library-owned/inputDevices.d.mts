type LinkChange={action:"link";device:{key:string;kind:string;name:string}}|{action:"unlink";key:string};
export function mountInputs(host: HTMLElement, owner: string, sync?:(change?:LinkChange)=>Promise<unknown>, phoneSlot?:HTMLElement|null): () => void;
