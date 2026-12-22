import {useCallback,useEffect,useState} from "react";
import {createPortal} from "react-dom";
import {Bell,CheckCheck} from "lucide-react";
const API=(import.meta.env.VITE_API_BASE_URL??"").replace(/\/$/,"");
type Notice={id:string;notification_type:string;title:string;message:string;created_at:string;read_at?:string|null};
export default function NotificationCenter({token}:{token:string}){
 const [items,setItems]=useState<Notice[]>([]),[unread,setUnread]=useState(0),[open,setOpen]=useState(false);
 const load=useCallback(async()=>{try{const r=await fetch(API+"/api/v1/notifications",{headers:{Authorization:"Bearer "+token}});if(!r.ok)return;const p=await r.json();setItems(p.data??[]);setUnread(p.unreadCount??0);}catch{}},[token]);
 useEffect(()=>{void load();const id=window.setInterval(()=>void load(),60000);return()=>window.clearInterval(id);},[load]);
 const read=async(id:string)=>{try{await fetch(API+"/api/v1/notifications/"+id+"/read",{method:"PATCH",headers:{Authorization:"Bearer "+token}});await load();}catch{}};
 const readAll=async()=>{try{await fetch(API+"/api/v1/notifications/read-all",{method:"POST",headers:{Authorization:"Bearer "+token}});await load();}catch{}};
 return <><div className="notification-center"><button className="notification-trigger" aria-label="Notifications" aria-expanded={open} onClick={()=>{setOpen(x=>!x);void load();}}><Bell size={18}/>{unread>0&&<i>{unread>99?"99+":unread}</i>}</button></div>{open&&createPortal(<><button className="notification-dismiss" aria-label="Close notifications" onClick={()=>setOpen(false)}/><section className="notification-popover" role="dialog" aria-label="Notifications"><header><div><b>Notifications</b><small>{unread} unread</small></div><button onClick={()=>void readAll()} disabled={!unread}><CheckCheck size={14}/> Read all</button></header><div className="notification-items">{items.map(x=><button key={x.id} className={"notification-item "+(!x.read_at?"unread":"")} onClick={()=>void read(x.id)}><span>{x.title}</span><small>{x.message}</small><time>{new Date(x.created_at).toLocaleString("en-IN")}</time></button>)}{!items.length&&<div className="notification-empty">You're all caught up.</div>}</div></section></>,document.body)}</>;
}
