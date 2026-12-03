require('dotenv').config();
const express=require('express'),pg=require('pg'),crypto=require('crypto');
pg.types.setTypeParser(1082,v=>v); // DATE -> 'YYYY-MM-DD'
const pool=new pg.Pool({connectionString:process.env.DATABASE_URL,ssl:process.env.DATABASE_SSL=='true'?{rejectUnauthorized:false}:false}),SECRET=process.env.SECRET||'dev';
const app=express();
process.on('unhandledRejection',e=>console.error('Erreur :',e.message));
const _w=f=>f.constructor.name==='AsyncFunction'?(q,r,n)=>f(q,r,n).catch(e=>{console.error('Erreur BD :',e.message);r.status(500).json({error:'Base de données inaccessible : '+e.message})}):f;
for(const m of['get','post','put','delete','use']){const o=app[m].bind(app);app[m]=(...a)=>m=='get'&&a.length==1?o(...a):o(...a.map(x=>typeof x=='function'?_w(x):x))}app.use(express.json());app.use(express.static('public'));
const hm=b=>crypto.createHmac('sha256',SECRET).update(b).digest('base64url');
const sign=u=>{const b=Buffer.from(JSON.stringify(u)).toString('base64url');return b+'.'+hm(b)};
const verify=t=>{const[b,s]=(t||'').split('.');return b&&s===hm(b)?JSON.parse(Buffer.from(b,'base64url')):null};
const A=['admin','directeur','prof','compta','parent','eleve'];
const T={classes:{c:['nom','capacite'],w:['admin']},
eleves:{c:['matricule','nom','classe_id','parent','date_naissance'],w:['admin','compta']},
salles:{c:['nom','capacite'],w:['admin']},
edt:{c:['jour','heure','classe_id','matiere','prof_id','salle_id'],w:['admin']},
evenements:{c:['type','titre','description','matiere','classe_id','prof_id','date_remise'],w:['admin','prof']},
notes:{c:['eleve_id','matiere','coef','note','trimestre'],w:['admin','prof']},
absences:{c:['eleve_id','date','type','justifiee','motif','prof_id'],w:['admin','prof']},
paiements:{c:['eleve_id','montant','mode','date'],w:['admin','compta']},
messages:{c:['de','a_role','eleve_id','objet','texte'],w:A}};
const scope=(t,u)=>{if(!['parent','eleve'].includes(u.role))return['',[]];
if(t=='eleves')return[' WHERE id=$1',[u.eid]];
if(['notes','absences','paiements'].includes(t))return[' WHERE eleve_id=$1',[u.eid]];
if(['edt','evenements'].includes(t))return[' WHERE classe_id=(SELECT classe_id FROM eleves WHERE id=$1)',[u.eid]];
if(t=='messages')return[' WHERE (eleve_id=$1 OR eleve_id IS NULL)',[u.eid]];return['',[]]};
app.post('/api/login',async(q,r)=>{const{rows}=await pool.query("SELECT u.id,u.role,u.nom,u.eleve_id,u.ecole_id,e.nom ecole FROM users u LEFT JOIN ecoles e ON e.id=u.ecole_id WHERE u.email=$1 AND u.pass_hash=crypt($2,u.pass_hash)",[q.body.email,q.body.password]);
if(!rows[0])return r.status(401).json({error:'Identifiants incorrects'});const u=rows[0];
r.json({token:sign({id:u.id,role:u.role,nom:u.nom,eid:u.eleve_id,ec:u.ecole_id}),user:{id:u.id,role:u.role,nom:u.nom,eid:u.eleve_id,ecole:u.ecole}})});
app.use('/api',(q,r,n)=>{q.u=verify((q.headers.authorization||'').slice(7));q.u?n():r.status(401).json({error:'Non connecté'})});
app.get('/api/profs',async(q,r)=>r.json((await pool.query("SELECT id,nom,matiere FROM users WHERE role='prof' AND ecole_id=$1 ORDER BY nom",[q.u.ec])).rows));
app.get('/api/stats',async(q,r)=>{if(!['admin','directeur','compta'].includes(q.u.role))return r.sendStatus(403);
const s=(await pool.query(`SELECT (SELECT count(*) FROM eleves WHERE ecole_id=$1) eleves,(SELECT count(*) FROM users WHERE role='prof' AND ecole_id=$1) profs,(SELECT count(*) FROM salles WHERE ecole_id=$1) salles,(SELECT coalesce(sum(montant),0) FROM paiements WHERE ecole_id=$1) encaisse,(SELECT count(*)*3000 FROM eleves WHERE ecole_id=$1) attendu,(SELECT count(*) FROM absences WHERE NOT justifiee AND ecole_id=$1) abs_nj`,[q.u.ec])).rows[0];
s.risque=(await pool.query(`SELECT e.nom,round(sum(n.note*n.coef)/sum(n.coef),1) moy FROM eleves e JOIN notes n ON n.eleve_id=e.id WHERE e.ecole_id=$1 GROUP BY e.id HAVING sum(n.note*n.coef)/sum(n.coef)<10`,[q.u.ec])).rows;r.json(s)});
const adm=(q,r,ro)=>ro.includes(q.u.role)||(r.status(403).json({error:'Accès refusé'}),false);
app.get('/api/comptes',async(q,r)=>{if(!adm(q,r,['admin']))return;r.json((await pool.query("SELECT id,nom,email,role FROM users WHERE ecole_id=$1 ORDER BY role,nom",[q.u.ec])).rows)});
app.post('/api/comptes',async(q,r)=>{if(!adm(q,r,['admin']))return;const b=q.body;if(!['prof','compta','directeur'].includes(b.role))return r.status(400).json({error:'Rôle invalide'});try{await pool.query("INSERT INTO users(ecole_id,email,pass_hash,role,nom,matiere) VALUES($1,$2,crypt($3,gen_salt('bf')),$4,$5,$6)",[q.u.ec,b.email,b.password,b.role,b.nom,b.role=='prof'?b.matiere:null]);r.json({})}catch(e){r.status(400).json({error:e.code=='23505'?'Cet e-mail existe déjà':e.message})}});
app.delete('/api/comptes/:id',async(q,r)=>{if(!adm(q,r,['admin']))return;try{await pool.query("DELETE FROM users WHERE id=$1 AND ecole_id=$2 AND role IN('prof','compta','directeur')",[q.params.id,q.u.ec]);r.json({})}catch(e){r.status(400).json({error:'Impossible : ce compte est lié à des données (cours, devoirs).'})}});
app.get('/api/ecoles',async(q,r)=>{if(!adm(q,r,['superadmin']))return;r.json((await pool.query("SELECT e.id,e.nom,e.ville,(SELECT email FROM users WHERE ecole_id=e.id AND role='admin' LIMIT 1) admin_email,(SELECT count(*) FROM eleves WHERE ecole_id=e.id) nb_eleves FROM ecoles e ORDER BY e.id")).rows)});
app.post('/api/ecoles',async(q,r)=>{if(!adm(q,r,['superadmin']))return;const b=q.body;try{const e=(await pool.query("INSERT INTO ecoles(nom,ville) VALUES($1,$2) RETURNING id",[b.nom,b.ville])).rows[0];await pool.query("INSERT INTO users(ecole_id,email,pass_hash,role,nom) VALUES($1,$2,crypt($3,gen_salt('bf')),'admin',$4)",[e.id,b.admin_email,b.password,b.admin_nom]);r.json({})}catch(e){r.status(400).json({error:e.code=='23505'?'Cet e-mail existe déjà':e.message})}});
app.get('/api/notifications',async(q,r)=>r.json((await pool.query("SELECT * FROM notifications WHERE user_id=$1 ORDER BY id DESC LIMIT 50",[q.u.id])).rows));
app.post('/api/lu',async(q,r)=>{await pool.query("UPDATE notifications SET lu=true WHERE user_id=$1",[q.u.id]);r.json({})});
app.get('/api/:t',async(q,r)=>{const n=q.params.t;if(!T[n])return r.sendStatus(404);const[w,p]=scope(n,q.u);r.json((await pool.query(`SELECT * FROM ${n}${w?w+' AND':' WHERE'} ecole_id=$${p.length+1} ORDER BY id`,[...p,q.u.ec])).rows)});
const wr=async(q,r)=>{const n=q.params.t,t=T[n];
if(!t||!t.w.includes(q.u.role)||(n=='messages'&&q.method!='POST'))return r.status(403).json({error:'Accès refusé (les messages envoyés sont immuables)'});
const b={...q.body};if(q.u.role=='prof')b.prof_id=q.u.id;if(n=='messages')b.de=q.u.nom;
if(n=='eleves'&&q.method!='DELETE'){const a=(Date.now()-new Date(b.date_naissance))/31557600000;if(!b.date_naissance||isNaN(a)||a<6||a>=13)return r.status(400).json({error:'Âge invalide : l’élève doit avoir entre 6 et 12 ans.'})}
const k=t.c.filter(c=>b[c]!==undefined&&b[c]!=='');if(q.method=='POST'){b.ecole_id=q.u.ec;k.push('ecole_id')}
try{let x;
if(q.method=='POST')x=await pool.query(`INSERT INTO ${n}(${k}) VALUES(${k.map((_,i)=>'$'+(i+1))}) RETURNING *`,k.map(c=>b[c]));
else if(q.method=='PUT')x=await pool.query(`UPDATE ${n} SET ${k.map((c,i)=>c+'=$'+(i+1))} WHERE id=$${k.length+1} AND ecole_id=$${k.length+2} RETURNING *`,[...k.map(c=>b[c]),q.params.id,q.u.ec]);
else x=await pool.query(`DELETE FROM ${n} WHERE id=$1 AND ecole_id=$2 RETURNING *`,[q.params.id,q.u.ec]);
if(n=='paiements'&&q.method=='POST'){const p=x.rows[0];await pool.query(`INSERT INTO messages(ecole_id,de,a_role,eleve_id,objet,texte) SELECT ${+q.u.ec},'Comptabilité','parent',$1::int,'Paiement reçu','Montant '||$2::text||' TND ('||$3::text||'). Nouveau solde : '||(3000-coalesce(sum(montant),0))||' TND. Le reçu est disponible dans le dossier de l’élève.' FROM paiements WHERE eleve_id=$1::int`,[p.eleve_id,p.montant,p.mode||''])}
if(n=='edt'||n=='evenements'){const e=x.rows[0];if(e&&e.classe_id){const tx=n=='edt'?'Changement dans l’emploi du temps ('+(q.method=='DELETE'?'séance supprimée':'séance modifiée ou ajoutée')+') : '+e.matiere+', '+e.jour+' '+e.heure:({devoir:'Nouveau devoir à faire',examen:'Nouvel examen',rattrapage:'Rattrapage programmé'}[e.type])+' : '+e.titre+' ('+(e.matiere||'')+'), pour le '+e.date_remise;
await pool.query(`INSERT INTO notifications(ecole_id,user_id,texte) SELECT ${+q.u.ec},u.id,$2 FROM users u JOIN eleves s ON s.id=u.eleve_id WHERE s.classe_id=$1 AND u.role IN('parent','eleve')`,[e.classe_id,tx])}}
let cp;if(n=='eleves'&&q.method=='POST'){const e=x.rows[0],pw=crypto.randomBytes(4).toString('hex')+'A1';cp='Comptes créés (mot de passe temporaire : '+pw+')\nparent'+e.id+'@ecole'+q.u.ec+'.tn\neleve'+e.id+'@ecole'+q.u.ec+'.tn';for(const[ro,nm]of[['parent','Parent de '+e.nom],['eleve',e.nom]])await pool.query("INSERT INTO users(ecole_id,email,pass_hash,role,nom,eleve_id) VALUES($1,$2,crypt($3,gen_salt('bf')),$4,$5,$6)",[q.u.ec,ro+e.id+'@ecole'+q.u.ec+'.tn',pw,ro,nm,e.id])}
r.json({...(x.rows[0]||{}),comptes:cp})}catch(e){r.status(e.code=='23505'?409:400).json({error:e.code=='23505'?'Conflit : doublon ou créneau déjà occupé (enseignant, salle ou classe).':e.code=='23503'?'Impossible : cet élément est lié à d’autres données.':e.message})}};
app.post('/api/:t',wr);app.put('/api/:t/:id',wr);app.delete('/api/:t/:id',wr);
(async()=>{try{if(!(await pool.query("SELECT to_regclass('public.users') t")).rows[0].t){await pool.query(require('fs').readFileSync(__dirname+'/schema.sql','utf8'));console.log('Base initialisée')}}catch(e){console.error('Init BD :',e.message)}})();
app.listen(process.env.PORT||3000,()=>console.log('http://localhost:'+(process.env.PORT||3000)));
