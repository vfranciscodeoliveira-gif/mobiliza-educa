import { initializeApp } from 'https://www.gstatic.com/firebasejs/11.10.0/firebase-app.js';
import { getAuth,connectAuthEmulator,signInAnonymously,signInWithEmailAndPassword,signOut,setPersistence,browserLocalPersistence,inMemoryPersistence } from 'https://www.gstatic.com/firebasejs/11.10.0/firebase-auth.js';
import { getFunctions,connectFunctionsEmulator,httpsCallable } from 'https://www.gstatic.com/firebasejs/11.10.0/firebase-functions.js';
import { initializeAppCheck,ReCaptchaEnterpriseProvider } from 'https://www.gstatic.com/firebasejs/11.10.0/firebase-app-check.js';
import { STAGING } from './config.js';
export async function connect(){
 const local=location.protocol==='http:'&&['localhost','127.0.0.1'].includes(location.hostname)&&location.port==='5100';
 if(!local&&(!STAGING||location.protocol!=='https:'||!/^za17-homolog-[a-z0-9-]+$/.test(STAGING.firebase?.projectId||'')||!STAGING.siteKey))throw Error('Homologação indisponível neste endereço.');
 const cfg=local?{projectId:'demo-zona-azul-v17',apiKey:'demo-key-za17',authDomain:'demo-zona-azul-v17.firebaseapp.com',appId:'1:1234567890:web:za17demo'}:STAGING.firebase;
 async function make(name,persistence){
  const app=initializeApp(cfg,name);
  if(!local)initializeAppCheck(app,{provider:new ReCaptchaEnterpriseProvider(STAGING.siteKey),isTokenAutoRefreshEnabled:true});
  const auth=getAuth(app),fn=getFunctions(app,'us-central1');
  if(local){connectAuthEmulator(auth,'http://127.0.0.1:9199',{disableWarnings:true});connectFunctionsEmulator(fn,'127.0.0.1',5101)}
  await setPersistence(auth,persistence);await auth.authStateReady();
  const call=httpsCallable(fn,'zonaAzul17',{timeout:30000});
  return {auth,api:async(acao,dados={})=>(await call({acao,dados})).data};
 }
 const driver=await make('za17-motorista',browserLocalPersistence),staff=await make('za17-equipe',inMemoryPersistence);
 return {
  // Sessões independentes: entrar na equipe não perde o UID anônimo do motorista.
  async driver(){if(driver.auth.currentUser&&!driver.auth.currentUser.isAnonymous)await signOut(driver.auth);if(!driver.auth.currentUser)await signInAnonymously(driver.auth);return driver.api},
  async staff(email,password){await signInWithEmailAndPassword(staff.auth,email,password);await staff.auth.currentUser.getIdToken(true);return staff.api},
  async leaveStaff(){await signOut(staff.auth)},
 };
}
