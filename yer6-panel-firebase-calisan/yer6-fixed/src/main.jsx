import React, { useEffect, useMemo, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { initializeApp } from 'firebase/app';
import { getFirestore, collection, doc, getDocs, setDoc, deleteDoc, updateDoc, addDoc, onSnapshot, serverTimestamp } from 'firebase/firestore';
import { CheckCircle2, XCircle, Shield, UserPlus, LogOut, RefreshCw } from 'lucide-react';
import './style.css';

const firebaseConfig = {
  apiKey: import.meta.env.VITE_FIREBASE_API_KEY,
  authDomain: import.meta.env.VITE_FIREBASE_AUTH_DOMAIN,
  projectId: import.meta.env.VITE_FIREBASE_PROJECT_ID,
  storageBucket: import.meta.env.VITE_FIREBASE_STORAGE_BUCKET,
  messagingSenderId: import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID,
  appId: import.meta.env.VITE_FIREBASE_APP_ID,
};

const hasFirebase = Object.values(firebaseConfig).every(Boolean);
const app = hasFirebase ? initializeApp(firebaseConfig) : null;
const db = app ? getFirestore(app) : null;

const DEFAULT_ADMIN = {
  username: 'Arda Eker',
  discordId: '1144954440667910155',
  password: 'Arda1234',
  role: 'General Admin',
  canApprove: true,
  canStaff: true,
};

function uid() { return Math.random().toString(36).slice(2) + Date.now().toString(36); }
function clean(v) { return String(v || '').trim(); }

function Field({ label, value, onChange, type='text', placeholder='' }) {
  return <label className="fieldWrap"><span>{label}</span><input type={type} value={value} placeholder={placeholder} onChange={e=>onChange(e.target.value)} /></label>;
}
function TextArea({ label, value, onChange, placeholder='' }) {
  return <label className="fieldWrap full"><span>{label}</span><textarea value={value} placeholder={placeholder} onChange={e=>onChange(e.target.value)} /></label>;
}
function Button({ children, onClick, variant='primary', disabled=false }) {
  return <button disabled={disabled} onClick={onClick} className={`btn ${variant}`}>{children}</button>;
}

function App(){
  const [screen, setScreen] = useState('login');
  const [mode, setMode] = useState('admin');
  const [auth, setAuth] = useState({ discordId:'', password:'', username:'', steamUrl:'' });
  const [admin, setAdmin] = useState(null);
  const [player, setPlayer] = useState(null);
  const [admins, setAdmins] = useState([]);
  const [pending, setPending] = useState([]);
  const [players, setPlayers] = useState([]);
  const [apps, setApps] = useState([]);
  const [tickets, setTickets] = useState([]);
  const [logs, setLogs] = useState([]);
  const [msg, setMsg] = useState('');
  const [tab, setTab] = useState('Oyuncu Onayları');
  const [staffForm, setStaffForm] = useState({ username:'', discordId:'', password:'123456', role:'Staff I' });
  const [appForm, setAppForm] = useState({ name:'', age:'', experience:'', reason:'' });

  async function log(text){
    setMsg(text);
    if(db) await addDoc(collection(db,'logs'), { text, at: serverTimestamp() }).catch(()=>{});
  }

  useEffect(()=>{
    if(!db){ setMsg('Firebase env eksik. Vercel Ortam Değişkenlerini kontrol et.'); return; }
    async function seed(){
      const snap = await getDocs(collection(db,'admins'));
      if(snap.empty) await setDoc(doc(db,'admins', DEFAULT_ADMIN.discordId), DEFAULT_ADMIN);
    }
    seed().catch(e=>setMsg('Firebase bağlantı hatası: ' + e.message));
    const unsubs = [
      onSnapshot(collection(db,'admins'), s=>setAdmins(s.docs.map(d=>({id:d.id,...d.data()}))), e=>setMsg('Admins okunamadı: '+e.message)),
      onSnapshot(collection(db,'pendingPlayers'), s=>setPending(s.docs.map(d=>({id:d.id,...d.data()}))), e=>setMsg('Başvurular okunamadı: '+e.message)),
      onSnapshot(collection(db,'players'), s=>setPlayers(s.docs.map(d=>({id:d.id,...d.data()}))), e=>setMsg('Oyuncular okunamadı: '+e.message)),
      onSnapshot(collection(db,'staffApplications'), s=>setApps(s.docs.map(d=>({id:d.id,...d.data()}))), e=>setMsg('Yetkili başvuruları okunamadı: '+e.message)),
      onSnapshot(collection(db,'tickets'), s=>setTickets(s.docs.map(d=>({id:d.id,...d.data()}))), e=>setMsg('Ticketlar okunamadı: '+e.message)),
      onSnapshot(collection(db,'logs'), s=>setLogs(s.docs.map(d=>({id:d.id,...d.data()})).slice(-30).reverse()), ()=>{}),
    ];
    return ()=>unsubs.forEach(u=>u&&u());
  },[]);

  async function loginAdmin(){
    const found = admins.find(a=>clean(a.discordId)===clean(auth.discordId) && clean(a.password)===clean(auth.password));
    if(!found) return log('Admin giriş başarısız. Discord ID veya şifre hatalı.');
    setAdmin(found); setScreen('admin'); setAuth({discordId:'',password:'',username:'',steamUrl:''});
    log(`${found.username} admin girişi yaptı.`);
  }
  async function loginPlayer(){
    const found = players.find(p=>clean(p.discordId)===clean(auth.discordId) && clean(p.password)===clean(auth.password));
    if(!found){
      const wait = pending.find(p=>clean(p.discordId)===clean(auth.discordId));
      return log(wait ? 'Hesabın onay bekliyor.' : 'Oyuncu giriş başarısız veya onaysız.');
    }
    setPlayer(found); setScreen('player'); setAuth({discordId:'',password:'',username:'',steamUrl:''});
    log(`${found.username} oyuncu girişi yaptı.`);
  }
  async function registerPlayer(){
    const discordId = clean(auth.discordId), username=clean(auth.username), password=clean(auth.password), steamUrl=clean(auth.steamUrl);
    if(!discordId || !username || !password || !steamUrl) return log('Kayıt için tüm alanlar zorunlu.');
    if(pending.some(p=>p.discordId===discordId) || players.some(p=>p.discordId===discordId)) return log('Bu Discord ID zaten kayıtlı veya onay bekliyor.');
    await setDoc(doc(db,'pendingPlayers',discordId), { discordId, username, password, steamUrl, status:'Onay Bekliyor', createdAt: serverTimestamp() });
    await log(`Yeni oyuncu kayıt başvurusu: ${username} (${discordId})`);
    setMode('player');
  }
  async function approvePlayer(p){
    await setDoc(doc(db,'players',p.discordId), { ...p, status:'Onaylandı', approvedBy: admin.username, approvedAt: serverTimestamp() });
    await deleteDoc(doc(db,'pendingPlayers',p.discordId));
    log(`${p.username} onaylandı.`);
  }
  async function rejectPlayer(p){ await deleteDoc(doc(db,'pendingPlayers',p.discordId)); log(`${p.username} reddedildi.`); }
  async function addStaff(){
    const f = staffForm;
    if(!clean(f.username)||!clean(f.discordId)||!clean(f.password)) return log('Yetkili eklemek için ad, Discord ID ve şifre gerekli.');
    await setDoc(doc(db,'admins',clean(f.discordId)), { username:clean(f.username), discordId:clean(f.discordId), password:clean(f.password), role:f.role, canApprove:true, canStaff:false });
    setStaffForm({ username:'', discordId:'', password:'123456', role:'Staff I' }); log('Yetkili eklendi.');
  }
  async function submitStaffApp(){
    if(!player) return;
    if(apps.some(a=>a.discordId===player.discordId)) return log('Bu hesap zaten yetkili başvurusu göndermiş.');
    if(!clean(appForm.name)||!clean(appForm.reason)) return log('Ad ve neden alanı zorunlu.');
    await setDoc(doc(db,'staffApplications',player.discordId), { ...appForm, discordId: player.discordId, steamUrl: player.steamUrl, status:'Bekliyor', locked:false, createdAt: serverTimestamp() });
    setAppForm({ name:'', age:'', experience:'', reason:'' }); log('Yetkili başvurusu gönderildi.');
  }
  async function updateApp(a,status){ await updateDoc(doc(db,'staffApplications',a.id), { status, locked:true, decidedBy: admin.username, decidedAt: serverTimestamp() }); log(`Başvuru ${status}: ${a.name}`); }

  const count = useMemo(()=>({pending:pending.length,players:players.length,apps:apps.filter(a=>a.status==='Bekliyor').length}),[pending,players,apps]);

  if(screen==='login') return <div className="page"><div className="loginBox"><h1>YER6 Panel</h1><p>Firebase bağlantılı kayıt ve yetkili sistemi</p>{msg&&<div className="msg">{msg}</div>}<div className="switch"><button onClick={()=>setMode('admin')} className={mode==='admin'?'on':''}>Admin Giriş</button><button onClick={()=>setMode('player')} className={mode==='player'?'on':''}>Oyuncu Giriş</button><button onClick={()=>setMode('register')} className={mode==='register'?'on':''}>Oyuncu Kayıt</button></div>{mode==='register'&&<Field label="Kullanıcı adı" value={auth.username} onChange={v=>setAuth({...auth,username:v})}/>}<Field label="Discord ID" value={auth.discordId} onChange={v=>setAuth({...auth,discordId:v})}/><Field label="Şifre" type="password" value={auth.password} onChange={v=>setAuth({...auth,password:v})}/>{mode==='register'&&<Field label="Steam linki" value={auth.steamUrl} onChange={v=>setAuth({...auth,steamUrl:v})}/>}<Button onClick={mode==='admin'?loginAdmin:mode==='player'?loginPlayer:registerPlayer}>{mode==='admin'?'Admin Girişi Yap':mode==='player'?'Oyuncu Girişi Yap':'Kayıt Başvurusu Gönder'}</Button><small>İlk admin: 1144954440667910155 / Arda1234</small></div></div>;

  if(screen==='player') return <div className="panel"><header><div><h1>YER6 Oyuncu Paneli</h1><p>{player.username} • {player.discordId}</p></div><Button variant="ghost" onClick={()=>{setPlayer(null);setScreen('login')}}><LogOut size={16}/> Çıkış</Button></header><main className="content"><section className="card"><h2>Yetkili Başvurusu</h2>{msg&&<div className="msg">{msg}</div>}<Field label="Ad Soyad" value={appForm.name} onChange={v=>setAppForm({...appForm,name:v})}/><Field label="Yaş" value={appForm.age} onChange={v=>setAppForm({...appForm,age:v})}/><TextArea label="Deneyim" value={appForm.experience} onChange={v=>setAppForm({...appForm,experience:v})}/><TextArea label="Neden yetkili olmak istiyorsun?" value={appForm.reason} onChange={v=>setAppForm({...appForm,reason:v})}/><Button onClick={submitStaffApp}>Başvuru Gönder</Button></section></main></div>;

  return <div className="panel"><aside><div className="brand"><Shield/> YER6 Admin</div>{['Oyuncu Onayları','Başvurular','Yetkililer','Oyuncular','Loglar'].map(t=><button key={t} onClick={()=>setTab(t)} className={tab===t?'active':''}>{t}</button>)}</aside><div className="main"><header><div><h1>{tab}</h1><p>{admin.username} • {admin.role}</p></div><Button variant="ghost" onClick={()=>{setAdmin(null);setScreen('login')}}><LogOut size={16}/> Çıkış</Button></header>{msg&&<div className="msg">{msg}</div>}<div className="stats"><div>Onay Bekleyen: <b>{count.pending}</b></div><div>Oyuncu: <b>{count.players}</b></div><div>Yetkili Başvuru: <b>{count.apps}</b></div></div>{tab==='Oyuncu Onayları'&&<section className="card">{pending.length===0?<p>Bekleyen kayıt yok.</p>:pending.map(p=><div className="row" key={p.discordId}><div><b>{p.username}</b><p>{p.discordId}</p><small>{p.steamUrl}</small></div><div><Button onClick={()=>approvePlayer(p)}><CheckCircle2 size={16}/> Onayla</Button><Button variant="danger" onClick={()=>rejectPlayer(p)}><XCircle size={16}/> Reddet</Button></div></div>)}</section>}{tab==='Başvurular'&&<section className="card">{apps.length===0?<p>Yetkili başvurusu yok.</p>:apps.map(a=><div className="row" key={a.id}><div><b>{a.name}</b><p>{a.discordId} • {a.status}</p><small>{a.reason}</small></div><div><Button disabled={a.locked} onClick={()=>updateApp(a,'Kabul Edildi')}>Kabul</Button><Button disabled={a.locked} variant="danger" onClick={()=>updateApp(a,'Reddedildi')}>Red</Button></div></div>)}</section>}{tab==='Yetkililer'&&<section className="card"><h2>Yetkili Ekle</h2><div className="grid"><Field label="Ad" value={staffForm.username} onChange={v=>setStaffForm({...staffForm,username:v})}/><Field label="Discord ID" value={staffForm.discordId} onChange={v=>setStaffForm({...staffForm,discordId:v})}/><Field label="Şifre" value={staffForm.password} onChange={v=>setStaffForm({...staffForm,password:v})}/><label className="fieldWrap"><span>Rütbe</span><select value={staffForm.role} onChange={e=>setStaffForm({...staffForm,role:e.target.value})}><option>Staff I</option><option>Head Staff</option><option>Moderator</option><option>Admin</option><option>General Admin</option></select></label></div><Button onClick={addStaff}><UserPlus size={16}/> Yetkili Ekle</Button><hr/>{admins.map(a=><div className="row" key={a.discordId}><div><b>{a.username}</b><p>{a.discordId} • {a.role}</p></div></div>)}</section>}{tab==='Oyuncular'&&<section className="card">{players.map(p=><div className="row" key={p.discordId}><div><b>{p.username}</b><p>{p.discordId}</p><small>{p.steamUrl}</small></div></div>)}</section>}{tab==='Loglar'&&<section className="card"><Button onClick={()=>log('Log test edildi.')}><RefreshCw size={16}/> Test Log</Button>{logs.map(l=><div className="log" key={l.id}>{l.text}</div>)}</section>}</div></div>;
}

createRoot(document.getElementById('root')).render(<App/>);
