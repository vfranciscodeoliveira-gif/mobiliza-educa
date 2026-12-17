import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { randomBytes } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { criarServico,memoria,Erro } from './core.mjs';
import { resolve } from 'node:path';
const root=fileURLToPath(new URL('../../zona-azul/',import.meta.url));
const port=Number(process.env.ZA16_PORT||8160);
if(!Number.isInteger(port)||port<1024||port>65535) throw Error('Porta inválida');
const endpoint='http://127.0.0.1:'+port;
const store=memoria({'config/operacao':{ativa:true}});
const executar=criarServico({store,segredo:randomBytes(48).toString('hex')});
const files={'/':'operacao16.html','/operacao16.html':'operacao16.html','/operacao16.js':'operacao16.js','/operacao16.css':'operacao16.css','/operacao16-ocr.html':'operacao16-ocr.html'};
const tipos={html:'text/html; charset=utf-8',js:'text/javascript; charset=utf-8',css:'text/css; charset=utf-8'};
const roles=new Set(['motorista','fiscal','gestor']);
const sessions=new Map();
function json(res,status,obj){res.writeHead(status,{'Content-Type':'application/json; charset=utf-8'});res.end(JSON.stringify(obj))}
const server=createServer(async(req,res)=>{
  res.setHeader('Cache-Control','no-store');
  res.setHeader('X-Content-Type-Options','nosniff');
  res.setHeader('Referrer-Policy','no-referrer');
  res.setHeader('X-Frame-Options','SAMEORIGIN');
  if(req.headers.host!=='127.0.0.1:'+port)return json(res,403,{message:'Use o endereço local indicado.'});
  const pathname=new URL(req.url,endpoint).pathname;
  if(req.method==='GET'&&files[pathname]){
    try{const f=files[pathname];res.setHeader('Content-Type',tipos[f.split('.').pop()]);return res.end(await readFile(resolve(root,f)))}catch{return json(res,404,{message:'Arquivo ausente'})}
  }
  if(req.method!=='POST'||!['/api/sessao','/api/operacao'].includes(pathname))return json(res,404,{message:'Não encontrado'});
  if(req.headers.origin!==endpoint||!req.headers['content-type']?.startsWith('application/json'))return json(res,403,{message:'Origem não autorizada'});
  try{
    let chunks=[],size=0;
    for await(const c of req){size+=c.length;if(size>4096){return json(res,413,{message:'Solicitação excessiva'})}chunks.push(c)}
    const body=JSON.parse(Buffer.concat(chunks).toString('utf8'));
    if(pathname==='/api/sessao'){
      if(!roles.has(body.role))return json(res,400,{message:'Perfil inválido'});
      // Os perfis só existem nesta instância local e usam identidades fictícias.
      const existing=sessions.get(body.token);
      if(existing?.role===body.role)return json(res,200,{token:body.token});
      if(sessions.size>1000)return json(res,429,{message:'Limite de sessões de demonstração'});
      const token=randomBytes(32).toString('hex');
      sessions.set(token,{uid:'demo-'+body.role+'-'+randomBytes(12).toString('hex'),role:body.role});
      return json(res,200,{token});
    }
    const token=req.headers.authorization?.replace(/^Bearer /,'');
    const auth=sessions.get(token);
    const result=await executar(body.acao,body.dados||{},auth);
    return json(res,200,result);
  }catch(e){if(e instanceof Erro)return json(res,400,{code:e.code,message:e.message});if(e instanceof SyntaxError)return json(res,400,{message:'Solicitação inválida'});return json(res,500,{message:'Não foi possível concluir.'})}
});
server.listen(port,'127.0.0.1',()=>console.log('Zona Azul V16 — HOMOLOGAÇÃO LOCAL / somente amostras, dados em memória.\n'+endpoint+'/operacao16.html\nCtrl+C encerra o servidor e apaga a sessão de teste.'));
