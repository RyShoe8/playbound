export type ThreadOrder = "top" | "new" | "old";
type Comment = { _id:string; quotedReplyId?:string|null; createdAt:string|Date };

// Iterative so even an imported conversation thousands of replies deep is safe.
// Replies to deleted comments remain visible without exposing the deleted text.
export function flattenThread<T extends Comment>(list:T[],order:ThreadOrder,scores:Record<string,number>,closed:Set<string>){
  const ids=new Set(list.map(r=>r._id)), children=new Map<string,T[]>();
  for(const row of list){
    const id=row.quotedReplyId;
    const parent=id && ids.has(id) && id!==row._id ? id : "";
    const group=children.get(parent)??[];
    group.push(row);
    children.set(parent,group);
  }
  for(const group of children.values()) group.sort((a,b)=>{
    const score=order==="top"?(scores[b._id]??0)-(scores[a._id]??0):0;
    return score || (order==="new"?-1:1)*(+new Date(a.createdAt)- +new Date(b.createdAt));
  });
  type Row = {comment:T;depth:number;descendants:number};
  const rows:Row[]=[],seen=new Set<string>();
  const stack:{comment:T;depth:number;end?:number}[]=[];
  function visit(root:T){
    stack.push({comment:root,depth:0});
    while(stack.length){
      const {comment,depth,end}=stack.pop()!;
      if(end!=null){rows[end].descendants=rows.length-end-1;continue;}
      if(seen.has(comment._id))continue;
      seen.add(comment._id);
      stack.push({comment,depth,end:rows.length});
      rows.push({comment,depth,descendants:0});
      const group=children.get(comment._id)??[];
      for(let i=group.length-1;i>=0;i--)stack.push({comment:group[i],depth:depth+1});
    }
  }
  for(const root of children.get("")??[])visit(root);
  for(const item of list)if(!seen.has(item._id))visit(item); // break corrupt cycles
  const visible:Row[]=[];
  for(let i=0;i<rows.length;i++){
    const row=rows[i];
    visible.push(row);
    if(closed.has(row.comment._id))i+=row.descendants;
  }
  return visible;
}
