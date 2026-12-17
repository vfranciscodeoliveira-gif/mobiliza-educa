// Somente dados fictícios no emulator; jamais toca Firebase real.
import { initializeApp, deleteApp } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import { getFirestore } from 'firebase-admin/firestore';
import { randomBytes } from 'node:crypto';
const PROJECT='demo-zona-azul-v17';
if(process.env.FIREBASE_AUTH_EMULATOR_HOST!=='127.0.0.1:9199'||process.env.FIRESTORE_EMULATOR_HOST!=='127.0.0.1:8180'||process.env.GCLOUD_PROJECT!==PROJECT)
 throw Error('Ambiente de emulador inválido. Use os comandos documentados.');
const app=initializeApp({projectId:PROJECT});
for(const perfil of ['gestor','fiscal']){
 const email=perfil+'@za17.example.test',password=randomBytes(15).toString('base64url'),auth=getAuth(app),db=getFirestore(app);
 let user;
 try{user=await auth.getUserByEmail(email);await auth.updateUser(user.uid,{password,disabled:false})}
 catch(e){if(e.code!=='auth/user-not-found')throw e;user=await auth.createUser({email,password,emailVerified:true})}
 await auth.setCustomUserClaims(user.uid,{za17Role:perfil});
 await db.doc('za17_agentes/'+user.uid).set({ativo:true,perfil});
 console.log(perfil.toUpperCase(),email,'senha de teste:',password);
}
console.log('Contas do emulador recriadas; inicie sessão no painel e ative a homologação.');

await deleteApp(app);
