/* Large mos.ru XML files are decoded and parsed incrementally off the UI thread. */
importScripts('vendor/sax-1.6.1.js');

self.onmessage=async({data:{blob,serviceCodes}})=>{
 try{
  const header=new Uint8Array(await blob.slice(0,200).arrayBuffer());
  const declaration=new TextDecoder('ascii').decode(header);
  const enc=header[0]===255&&header[1]===254||header[1]===0?'utf-16le':
    header[0]===254&&header[1]===255||header[0]===0?'utf-16be':(declaration.match(/encoding\s*=\s*["']([^"']+)/i)?.[1]||'utf-8');
  const decoder=new TextDecoder(enc),parser=sax.parser(true,{xmlns:true,strictEntities:true});
  const fieldNames=new Set(['ServiceNumber','ServiceCode','RegDate']);
  const cadNames=new Set(['object_number','address_mark','CadastralNumber','cadastral_number','cadnumber']);
  const values=new Map(),cads=new Set(),fields=[];
  let depth=0,application=false;
  parser.ondoctype=()=>{throw Error('XML с внешним описанием документа не поддерживается.');};
  parser.onerror=()=>{throw Error('Не удалось прочитать XML. Проверьте формат исходного файла заявки.');};
  parser.onopentag=node=>{
   depth++;
   if(depth===1)application=node.local==='ServiceApplication';
   if(application && (fieldNames.has(node.local)||cadNames.has(node.local)))
    fields.push({depth,name:node.local,text:'',cad:cadNames.has(node.local)});
  };
  function scanCad(field,text,final){
   // Retain a possible unfinished number across SAX text events.
   const combined=field.text+text;
   const end=final?combined.length:Math.max(0,combined.length-48);
   for(const hit of combined.matchAll(/\b\d{2}:\d{2}:\d{5,9}:\d{1,12}\b/g)){
    if(final || hit.index+hit[0].length<combined.length)cads.add(hit[0]);
   }
   field.text=combined.slice(end);
  }
  parser.ontext=parser.oncdata=text=>{
   for(const f of fields){
    if(f.cad){scanCad(f,text,false);continue;}
    if(f.text.length+text.length>4096)throw Error('Слишком длинное значение поля '+f.name+' в XML.');
    f.text+=text;
   }
  };
  parser.onclosetag=()=>{
   if(fields.at(-1)?.depth===depth){
    const f=fields.pop();
    if(f.cad)scanCad(f,'',true);
    else if(!values.has(f.name)||f.depth===2 && values.get(f.name).depth!==2)values.set(f.name,f);
   }
   depth--;
  };
  for(let at=0;at<blob.size;at+=256*1024){
   const bytes=await blob.slice(at,at+256*1024).arrayBuffer();
   parser.write(decoder.decode(bytes,{stream:true}));
  }
  parser.write(decoder.decode()).close();
  const value=name=>values.get(name)?.text.trim()||'';
  const serviceNumber=value('ServiceNumber');
  if(serviceNumber.length>320)throw Error('Слишком длинное значение ServiceNumber.');
  const serviceCode=value('ServiceCode');
  self.postMessage({result:application?{serviceNumber,cads:[...cads],serviceCode,branch:serviceCodes[serviceCode]||'',applicationDate:value('RegDate').slice(0,10)}:null});
 }catch(err){self.postMessage({error:err.message||'Не удалось прочитать XML заявки.'});}
};
