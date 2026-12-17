// Firebase real no ambiente de homologação; não opera no projeto público.
import { initializeApp } from 'firebase-admin/app';
import { getFirestore } from 'firebase-admin/firestore';
import { onCall, HttpsError } from 'firebase-functions/v2/https';
import { criarServico, Erro } from './core.mjs';
import { defineSecret } from 'firebase-functions/params';
const app=initializeApp();
const project=app.options.projectId||process.env.GCLOUD_PROJECT||process.env.GOOGLE_CLOUD_PROJECT;
const demo=process.env.FUNCTIONS_EMULATOR==='true'&&project==='demo-zona-azul-v17';
const stage=typeof project==='string'&&/^za17-homolog-[a-z0-9-]+$/.test(project);
const secret=defineSecret('ZA17_HMAC_SECRET');
const db=getFirestore(app);
const store={transaction(fn){return db.runTransaction(async t=>{
 const path=p=>db.doc('za17_'+p);
 return fn({get:async p=>{const s=await t.get(path(p));return s.exists?s.data():undefined},set:(p,v)=>t.set(path(p),v)});
})}};
export const zonaAzul17=onCall({
 region:'us-central1',enforceAppCheck:!demo,maxInstances:3,timeoutSeconds:30,
 ...(demo?{}:{secrets:[secret]})
},async req=>{
 if(!demo&&!stage)throw new HttpsError('failed-precondition','Projeto não autorizado. Use ambiente isolado de homologação.');
 if(!demo&&!req.app)throw new HttpsError('unauthenticated','App não verificado.');
 if(!req.auth?.uid)throw new HttpsError('unauthenticated','Identificação necessária.');
 const u=req.auth;
 try{
  const svc=criarServico({store,segredo:demo?'segredo-apenas-emulador-v17-nao-usar-em-producao':secret.value()});
  return await svc(req.data?.acao,req.data?.dados||{},{uid:u.uid,provider:u.token.firebase?.sign_in_provider,role:u.token.za17Role});
 }catch(e){if(e instanceof Erro)throw new HttpsError(e.code,e.message);throw new HttpsError('internal','Não foi possível concluir. Tente novamente.')}
});
