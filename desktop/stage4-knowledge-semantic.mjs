// Bounded, corpus-only latent semantic indexing. No ontology, synonym table,
// pretrained vectors, filesystem, native helper, network or provider dependency.
// A normalized TF-IDF matrix A is factorized with deflated power iteration on
// AᵀA; a separated leading subspace supplies Uᵀx query/document vectors.
// This models distributional association, NOT entailment/negation or language
// understanding. Terms absent from this exact collection cannot be inferred.
export const knowledgeTokens=text=>text.normalize('NFKC').toLocaleLowerCase('und').match(/[\p{L}\p{N}_]+/gu)??[];
export const LSI_LIMITS=Object.freeze({residentModels:8,fragments:256,terms:4096,nonzeros:32768,components:9,iterations:48,operations:25000000,minScore:0.8});
const unavailable=reason=>({status:'unavailable',engine:'local-corpus-lsi-v1',reason});
const dot=(a,b)=>{let sum=0;for(let i=0;i<a.length;i++)sum+=a[i]*b[i];return sum};
function normalize(v){const norm=Math.sqrt(dot(v,v));if(norm<1e-10)return false;for(let i=0;i<v.length;i++)v[i]/=norm;return true}
function orthogonalize(v,basis){for(let pass=0;pass<2;pass++)for(const b of basis){const d=dot(v,b);for(let i=0;i<v.length;i++)v[i]-=d*b[i]}}
const yieldTurn=()=>new Promise(resolve=>setImmediate(resolve));
export async function buildKnowledgeLSI(fragments,{guard=()=>{}}={}){
 guard();const documents=[];for(const f of fragments){if(documents.length===LSI_LIMITS.fragments)return unavailable('FRAGMENT_LIMIT');documents.push(f)}
 if(documents.length<6)return unavailable('CORPUS_TOO_SMALL');
 const vocabulary=new Map(),counts=[],frequency=[];let nonzeros=0;
 for(const f of documents){
  guard();if(typeof f.text!=='string'||f.text.length>1000)return unavailable('FRAGMENT_SIZE_LIMIT');const row=new Map();
  for(const token of knowledgeTokens(f.text)){
   if(!vocabulary.has(token)){if(vocabulary.size>=LSI_LIMITS.terms)return unavailable('TERM_LIMIT');vocabulary.set(token,vocabulary.size);frequency.push(0)}
   const term=vocabulary.get(token);row.set(term,(row.get(term)??0)+1);
  }
  nonzeros+=row.size;if(nonzeros>LSI_LIMITS.nonzeros)return unavailable('NONZERO_LIMIT');
  for(const term of row.keys())frequency[term]++;counts.push(row);
 }
 if(vocabulary.size<4)return unavailable('VOCABULARY_TOO_SMALL');
 const n=documents.length,m=vocabulary.size,idf=Float64Array.from(frequency,df=>df===n?0:1+Math.log(n/(1+df)));
 const columns=counts.map(row=>{
  const terms=Int32Array.from(row.keys()),weights=Float64Array.from(row,([t,tf])=>(1+Math.log(tf))*idf[t]);normalize(weights);return {terms,weights};
 });
 let operations=0;
 function multiply(v){
  if(operations+2*nonzeros>LSI_LIMITS.operations)return null;operations+=2*nonzeros;
  const terms=new Float64Array(m),out=new Float64Array(n);
  for(let d=0;d<n;d++){const c=columns[d];for(let j=0;j<c.terms.length;j++)terms[c.terms[j]]+=c.weights[j]*v[d]}
  for(let d=0;d<n;d++){const c=columns[d];for(let j=0;j<c.terms.length;j++)out[d]+=c.weights[j]*terms[c.terms[j]]}
  return out;
 }
 const basis=[],eigenvalues=[],residuals=[],maximum=Math.min(LSI_LIMITS.components,n-1,m-1);
 for(let k=0;k<maximum;k++){
  // Deterministic independent starts, never derived from a term's meaning.
  let seed=(0x9e3779b9^(k+1))>>>0;
  let v=Float64Array.from({length:n},()=>{seed^=seed<<13;seed^=seed>>>17;seed^=seed<<5;return (seed>>>0)/4294967296-0.5});
  orthogonalize(v,basis);if(!normalize(v))break;
  for(let iteration=0;iteration<LSI_LIMITS.iterations;iteration++){
   if(iteration%4===0){await yieldTurn();guard()}
   const next=multiply(v);if(!next)return unavailable('WORK_LIMIT');orthogonalize(next,basis);if(!normalize(next))break;
   const alignment=Math.abs(dot(v,next));v=next;if(1-alignment<1e-10)break;
  }
  const applied=multiply(v);if(!applied)return unavailable('WORK_LIMIT');const value=dot(v,applied);
  if(value<1e-8)break;
  const residual=Math.sqrt(applied.reduce((sum,x,i)=>sum+(x-value*v[i])**2,0));
  basis.push(v);eigenvalues.push(value);residuals.push(residual);
 }
 // A topic gap is required. Do not silently return full-rank lexical vectors,
 // or choose an arbitrary semantic rank for a corpus with no clear separation.
 const order=eigenvalues.map((_,i)=>i).sort((a,b)=>eigenvalues[b]-eigenvalues[a]);
 const vectors=order.map(i=>basis[i]),values=order.map(i=>eigenvalues[i]);
 let rank=0;
 for(let k=2;k<values.length;k++)if(values[k-1]/values[k]>=1.4){rank=k;break}
 if(!rank)return unavailable('NO_TOPIC_SEPARATION');
 if(order.slice(0,rank).some(i=>residuals[i]>0.02*eigenvalues[i]))return unavailable('NOT_CONVERGED');
 const termVectors=Array.from({length:m},()=>new Float64Array(rank));
 for(let d=0;d<n;d++){const c=columns[d];for(let j=0;j<c.terms.length;j++)for(let k=0;k<rank;k++)termVectors[c.terms[j]][k]+=c.weights[j]*vectors[k][d]/Math.sqrt(values[k])}
 const terms=new Map([...vocabulary].map(([token,t])=>[token,{idf:idf[t],embedding:termVectors[t]}]));
 const embeddings=documents.map((f,d)=>{const vector=Float64Array.from({length:rank},(_,k)=>Math.sqrt(values[k])*vectors[k][d]);normalize(vector);return {fragmentId:f.fragmentId,vector}});
 guard();
 return {status:'ready',engine:'local-corpus-lsi-v1',reason:null,rank,spectrum:values,fragmentCount:n,termCount:m,nonzeros,operations,terms,embeddings};
}
export function searchKnowledgeLSI(index,query){
 if(index?.status!=='ready')return {status:'unavailable',reason:index?.reason??'UNINDEXED',items:[]};
 if(typeof query!=='string'||query.length>200)return {status:'unavailable',reason:'QUERY_LIMIT',items:[]};
 const counts=new Map();for(const token of knowledgeTokens(query))counts.set(token,(counts.get(token)??0)+1);
 // No ignored unknown query terms: a partial-known query is not represented as
 // understanding its missing content. This mode never falls back to lexical.
 if(!counts.size||[...counts.keys()].some(token=>!index.terms.has(token)||!index.terms.get(token).idf))return {status:'unavailable',reason:'QUERY_OUT_OF_VOCABULARY',items:[]};
 const vector=new Float64Array(index.rank);
 for(const [token,tf]of counts){const term=index.terms.get(token),weight=(1+Math.log(tf))*term.idf;for(let k=0;k<index.rank;k++)vector[k]+=weight*term.embedding[k]}
 if(!normalize(vector))return {status:'unavailable',reason:'QUERY_OUTSIDE_SUBSPACE',items:[]};
 const items=[];for(const document of index.embeddings){const score=Math.max(-1,Math.min(1,dot(vector,document.vector)));if(score>=LSI_LIMITS.minScore)items.push({fragmentId:document.fragmentId,score})}
 return {status:'ready',reason:null,items};
}
export const semanticKnowledgeStatus=index=>index?{status:index.status,engine:index.engine,reason:index.reason,rank:index.rank??null,fragmentCount:index.fragmentCount??0,termCount:index.termCount??0}:unavailable('UNINDEXED');
