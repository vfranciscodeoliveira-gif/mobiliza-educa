// Adaptador de produção em preparação — NÃO implantar nem liberar sem homologação.
import { initializeApp } from 'firebase-admin/app';
import { getFirestore } from 'firebase-admin/firestore';
import { onCall, HttpsError } from 'firebase-functions/v2/https';
import { defineSecret } from 'firebase-functions/params';
import { criarServico, Erro } from './core.mjs';
initializeApp();
const db=getFirestore();
const secret=defineSecret('ZA16_HMAC_SECRET');
// Trava deliberada, independente da configuração no banco e do cliente.
// Alteração depende de aprovação formal, revisão de segurança e testes de integração.
const LIBERACAO_OFICIAL=false;
const store={
  transaction(fn){return db.runTransaction(async t=>{
    const path=p=>db.doc('za16_'+p);
    return fn({get:async p=>{const s=await t.get(path(p));return s.exists?s.data():undefined},set:(p,v)=>t.set(path(p),v)});
  })}
};
export const zonaAzul16=onCall({enforceAppCheck:true, secrets:[secret],maxInstances:5},async req=>{
  if(!LIBERACAO_OFICIAL)throw new HttpsError('failed-precondition','Operação oficial não homologada.');
  if(!req.auth?.uid)throw new HttpsError('unauthenticated','Identificação necessária.');
  // Papéis de equipe precisam de custom claim E autorização ativa neste módulo.
  const role=req.auth.token.za16Role;
  try{
    const svc=criarServico({store,segredo:secret.value(),simulacao:false,liberacaoOficial:LIBERACAO_OFICIAL});
    return await svc(req.data?.acao,req.data?.dados||{},{uid:req.auth.uid,role});
  }catch(e){
    if(e instanceof Erro)throw new HttpsError(e.code,e.message);
    throw new HttpsError('internal','Não foi possível concluir.');
  }
});
