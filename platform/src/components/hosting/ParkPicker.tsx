"use client";

import { useRef, useState } from "react";
import { parkExtension, PARK_LIMIT, PARK_TYPES } from "@/lib/dedicatedHosting/park";

export function ParkPicker({ onChange }: { onChange: (data: string) => void }) {
  const [parks, setParks] = useState<File[]>([]);
  const [selected, setSelected] = useState("");
  const [message, setMessage] = useState("");
  const generation = useRef(0);
  async function choose(list: File[], value: string) {
    const current = ++generation.current;
    setSelected(value);
    onChange("");
    setMessage("");
    if (value === "") return;
    const file = list[Number(value)];
    const ext = parkExtension(file.name);
    if (!ext || !file.size || file.size > PARK_LIMIT) {
      setMessage("Choose a compatible park up to 3 MiB.");
      return;
    }
    setMessage("Reading park…");
    try {
      const bytes = new Uint8Array(await file.arrayBuffer());
      if (generation.current !== current) return;
      let text = "";
      for (let i=0; i<bytes.length; i+=8192) text += String.fromCharCode(...bytes.subarray(i,i+8192));
      onChange(ext+"."+btoa(text));
      setMessage("Ready to upload with this server.");
    } catch {
      if (generation.current === current) setMessage("Couldn’t read that park. Try another file.");
    }
  }
  function scan(files: FileList | null) {
    const list = Array.from(files || []).filter(f=>parkExtension(f.name))
      .sort((a,b)=>(a.webkitRelativePath || a.name).localeCompare(b.webkitRelativePath || b.name));
    setParks(list);
    void choose(list,list.length===1?"0":"");
    if (!list.length) setMessage("No supported parks found in this folder.");
  }
  return <fieldset className="space-y-2 text-sm">
    <legend className="font-semibold">Starting park</legend>
    <p>Choose your RollerCoaster Tycoon folder to see its parks and scenarios, or select a saved park. Only the selected park uploads when you save. Players need the matching game assets.</p>
    <div className="flex flex-wrap gap-2">
      {["Choose folder","Choose file"].map((title,i)=><label key={title} className="cursor-pointer rounded border border-border px-3 py-2 focus-within:ring-2">
        {title}<input type="file" className="sr-only" {...(i ? {accept:PARK_TYPES.map(x=>"."+x).join(",")} : {webkitdirectory:"",multiple:true})}
          onChange={e=>{scan(e.currentTarget.files);e.currentTarget.value="";}} />
      </label>)}
    </div>
    {parks.length>0 && <select aria-label="Choose starting park" value={selected} className="w-full rounded border border-border bg-background p-2" onChange={e=>void choose(parks,e.target.value)}>
      <option value="">Select from {parks.length} parks and scenarios</option>
      {parks.map((file,index)=><option key={index} value={index} disabled={!file.size || file.size>PARK_LIMIT}>
        {file.webkitRelativePath || file.name}{file.size>PARK_LIMIT?" (over 3 MiB)":""}
      </option>)}
    </select>}
    <p role="status">{message}</p>
  </fieldset>;
}
