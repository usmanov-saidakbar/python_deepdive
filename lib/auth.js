const crypto=require('node:crypto');
const {promisify}=require('node:util');
const scrypt=promisify(crypto.scrypt);
const TTL=30*86400000;
const options={N:32768,r:8,p:3,maxmem:64*1024*1024};
const digest=value=>crypto.createHash('sha256').update(value).digest('hex');
const fault=(message,status=400)=>Object.assign(new Error(message),{status});
const normalize=value=>typeof value==='string'&&value.length<=254&&/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value.trim())?value.trim().toLowerCase():null;
async function hashPassword(password,salt=crypto.randomBytes(16).toString('hex')){return {salt,hash:(await scrypt(password,salt,64,options)).toString('hex')};}
function createAuth(storage,{now=Date.now}={}){
  return {
    async register(body){
      const email=normalize(body?.email),password=body?.password;
      if(!email||typeof password!=='string'||password.length<10||password.length>128)throw fault('Use a valid email and a password of 10–128 characters.');
      const credentials=await hashPassword(password);const user={id:crypto.randomUUID(),email,...credentials,createdAt:now()};
      if(!await storage.create('auth:user:'+email,user))throw fault('An account already exists. Log in instead.',409);
      return {id:user.id,email};
    },
    async login(body){
      const email=normalize(body?.email),password=body?.password;
      if(!email||typeof password!=='string'||password.length>128)throw fault('Incorrect email or password.',401);
      const user=await storage.get('auth:user:'+email);
      const actual=await hashPassword(password,user?.salt||'00000000000000000000000000000000');
      if(!user||!crypto.timingSafeEqual(Buffer.from(actual.hash,'hex'),Buffer.from(user.hash,'hex')))throw fault('Incorrect email or password.',401);
      return {id:user.id,email};
    },
    async session(user){const token=crypto.randomBytes(32).toString('hex');await storage.set('auth:session:'+digest(token),{user,expires:now()+TTL});return token;},
    async authenticate(token){if(typeof token!=='string'||!/^\w{64}$/.test(token))return null;const key='auth:session:'+digest(token),session=await storage.get(key);if(!session)return null;if(session.expires<=now()){await storage.remove(key);return null;}return session.user;},
    async logout(token){if(token)await storage.remove('auth:session:'+digest(token));},
  };
}
function installAuth(app,storage){
  const auth=createAuth(storage);const limits=new Map();
  const cookie=req=>String(req.headers.cookie||'').split(';').map(s=>s.trim()).find(s=>s.startsWith('lms_session='))?.slice(12);
  const cookieOptions=req=>({httpOnly:true,sameSite:'lax',secure:process.env.AUTH_COOKIE_SECURE==='true'||req.secure||req.get('x-forwarded-proto')==='https',path:'/',maxAge:TTL});
  app.use('/api',async(req,res,next)=>{
    res.set('Cache-Control','no-store');
    if(!['GET','HEAD','OPTIONS'].includes(req.method)){
      const origin=req.get('origin');let cross=false;try{cross=!!origin&&new URL(origin).host!==req.get('host');}catch{cross=true;}
      if(cross||req.get('sec-fetch-site')==='cross-site'||req.get('x-lms-request')!=='1')return res.status(403).json({error:'Reload this site before saving.'});
    }
    try{req.user=storage?await auth.authenticate(cookie(req)):null;next();}catch{res.status(503).json({error:'Account storage is unavailable.'});}
  });
  app.get('/api/auth/me',(req,res)=>req.user?res.json(req.user):res.status(401).json({error:'Please log in.'}));
  for(const action of ['register','login'])app.post('/api/auth/'+action,async(req,res)=>{
    if(!storage)return res.status(503).json({error:'Account storage is unavailable.'});
    const now=Date.now();for(const [k,v]of limits)if(v.until<now)limits.delete(k);
    for(const [key,max]of [['ip:'+req.ip,200],['email:'+normalize(req.body?.email),15]]){const entry=limits.get(key)||{count:0,until:now+15*60000};entry.count++;limits.set(key,entry);if(entry.count>max)return res.status(429).json({error:'Too many attempts. Try again in 15 minutes.'});}
    try{const user=await auth[action](req.body);await auth.logout(cookie(req));const token=await auth.session(user);res.cookie('lms_session',token,cookieOptions(req));res.status(action==='register'?201:200).json(user);}catch(e){res.status(e.status||500).json({error:e.status?e.message:'Could not complete sign-in. Retry.'});}
  });
  app.post('/api/auth/logout',async(req,res)=>{try{await auth.logout(cookie(req));res.clearCookie('lms_session',{...cookieOptions(req),maxAge:undefined});res.json({ok:true});}catch{res.status(503).json({error:'Could not log out. Retry.'});}});
  return auth;
}
function identity(req,res,value){
  if(!req.user){res.status(401).json({error:'Please log in.'});return null;}
  if(normalize(value)!==req.user.email){res.status(403).json({error:'This progress belongs to another account.'});return null;}
  return 'account:'+req.user.id;
}
module.exports={createAuth,installAuth,identity,hashPassword};
