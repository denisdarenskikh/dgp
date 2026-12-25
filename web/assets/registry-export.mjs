// Downloadable registries use the packaged JSZip library. The template contains only cell styles.
const applicationColumns = [
 ['number','Номер заявки',17], ['service','Единый номер обращения (mos.ru)',37],
 ['status','Статус заявки',25], ['object','Объект',45], ['resource','Ресурс',23],
 ['received','Поступление в реестр (МСК)',23,'datetime'], ['employee','Сотрудник МСР',31],
 ['id','Номер дела',18], ['applicant','Заявитель',39], ['cadastrals','Кадастровые номера',25],
 ['incoming','Входящий идентификатор заявки',28], ['address','Адрес',44],
 ['rso','Ресурсоснабжающая организация',35], ['category','Категория объекта',32],
 ['registered','Дата регистрации',18,'date'], ['base','Имя заявки в базе',34]
];
const conclusionColumns = [
 ['docNo','Номер заключения',22], ['documentKind','Вид документа',28],
 ['documentDate','Дата документа',18,'date'], ['number','Номер заявки',17],
 ['service','Единый номер обращения (mos.ru)',37], ['id','Номер дела',18],
 ['object','Объект',45], ['result','Результат сопоставления с КСИО',36],
 ['route','Маршрут',29], ['resource','Ресурс',23], ['employee','Сотрудник МСР',31],
 ['docAuthor','Автор заключения',31], ['kind','Вид проверки',24],
 ['basis','Документ-основание',37], ['act','Реквизиты правового акта КСИО',35],
 ['sheets','Листы КСИО по объекту',28], ['border','Положение относительно границ КСИО',34],
 ['actions','Мероприятия',45], ['note','Комментарий сотрудника',48]
];
const parcelColumns = [
 ['number','Номер заявки',17], ['service','Единый номер обращения (mos.ru)',37],
 ['id','Номер дела',18], ['position','Строка участка в заявке',18,'integer'],
 ['cad','Кадастровый номер',26], ['parcel','В базе кадастровых номеров',27],
 ['ksio','Совпадение по КСИО',24], ['scheme','Идентификатор КСИО',38],
 ['status','Статус проверки КСИО по заявке',27], ['category','Категория объекта определена',26]
];
const timingColumns = [
 ['number','Номер заявки',17], ['id','Номер дела',18], ['received','Поступление в реестр (МСК)',23,'datetime'],
 ['start','Начало работы (МСК)',23,'datetime'], ['assigned','Присвоение номера дела (МСК)',23,'datetime'],
 ['checked','Завершение проверки заявки (МСК)',23,'datetime'], ['end','Завершение (МСК)',23,'datetime'],
 ['rejected','Отклонение (МСК)',23,'datetime'], ['wait','Ожидание решения',22,'duration'],
 ['stage1','Данные заявки',21,'duration'], ['stage2','Проверка заявки',21,'duration'],
 ['stage3','Заключение',21,'duration'], ['work','Время дела',21,'duration'],
 ['cycle','Полный цикл',21,'duration']
];

function makeSheets(cases, documents, h, referenceTime) {
 const applications = {name:'Заявки', title:'Реестр заявок', columns:applicationColumns, rows:[]};
 const conclusions = {name:'Заключения', title:'Реестр заключений', columns:conclusionColumns, rows:[]};
 const parcels = {name:'Проверка заявки', title:'Сверка кадастровых номеров', columns:parcelColumns, rows:[]};
 const timing = {name:'Сроки', title:'Сроки обработки заявок', columns:timingColumns, rows:[]};
 const matchText = value => value == null ? 'Не проверялось' : value ? 'Да' : 'Нет';
 for (const c of cases) {
  const identity = {number:c.number, id:c.id, service:h.xmlServiceNumber(c)};
  const cadastralNumbers = h.cadRows(c);
  applications.rows.push({...c, ...identity, status:h.statusText(c),
   cadastrals:cadastralNumbers.filter(Boolean).join('\n')});
  if (c.checked!=null || c.docNo || c.end!=null) {
   const notice = !c.docNo && c.end!=null;
   conclusions.rows.push({...c, ...identity,
    documentKind:c.docNo?'Заключение':notice?'Уведомление о возврате':'Документ не сформирован',
    documentDate:c.docDate || (notice?h.day(c.end):'')});
  }
  const comparison = c.saved==null ? null : h.dualResult(c);
  cadastralNumbers.forEach((cad,i)=>{
   if (!cad.trim()) return;
   const check = comparison?.checks[i];
   parcels.rows.push({...identity, position:i+1, cad, parcel:matchText(check?.parcel),
    ksio:matchText(check?.ksio), scheme:check?.act, status:comparison?.info.status,
    category:comparison?.info.category});
  });
  const elapsed = h.times(c,referenceTime);
  const stages = new Set(h.visits(c).map(visit=>visit.stage));
  timing.rows.push({...c, ...identity, assigned:c.idAt??c.saved, work:c.start==null?null:elapsed.total,
   wait:h.elapsedSecs(c,'wait',referenceTime), cycle:h.elapsedSecs(c,'cycle',referenceTime),
   stage1:stages.has(1)?elapsed.parts[0]:null, stage2:stages.has(2)?elapsed.parts[1]:null,
   stage3:stages.has(3)?elapsed.parts[2]:null});
 }
 return documents?[conclusions,applications,parcels,timing]:[applications,conclusions,parcels,timing];
}

const sheetNS='http://schemas.openxmlformats.org/spreadsheetml/2006/main';
const officeRel='http://schemas.openxmlformats.org/officeDocument/2006/relationships';
const packageRel='http://schemas.openxmlformats.org/package/2006/relationships';
const xmlHeader='<?xml version="1.0" encoding="UTF-8" standalone="yes"?>';
const styleIndex={text:[20,33],date:[24,37],datetime:[25,38],duration:[26,39],integer:[27,40]};
function escapeXml(value) {
 return String(value??'').replace(/[\x00-\x08\x0B\x0C\x0E-\x1F\uD800-\uDFFF\uFFFE\uFFFF]/gu,'�')
  .replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;');
}
function columnName(index) {
 let result='';
 for(let i=index;i>0;i=Math.floor((i-1)/26))result=String.fromCharCode(65+(i-1)%26)+result;
 return result;
}
function stringCell(ref,style,value) {
 if(value==null || value==='')return '<c r="'+ref+'" s="'+style+'"/>';
 // Inline strings preserve leading zeroes and keep formula-like user text literal.
 const escaped = escapeXml(value).replace(/_x([0-9a-f]{4})_/gi,'_x005F_x$1_');
 return '<c r="'+ref+'" s="'+style+'" t="inlineStr"><is><t xml:space="preserve">'+escaped+'</t></is></c>';
}
function dateSerial(value) {
 const ru=/^(\d{2})\.(\d{2})\.(\d{4})$/.exec(value),iso=/^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
 if(!ru&&!iso)return null;
 const [year,month,day]=ru?[+ru[3],+ru[2],+ru[1]]:[+iso[1],+iso[2],+iso[3]];
 const t=new Date(Date.UTC(year,month-1,day));
 if(t.getUTCMonth()!==month-1||t.getUTCDate()!==day)return null;
 return t.getTime()/86400000+25569;
}
function numericValue(value,type,h) {
 if (value==null || value==='') return null;
 if (type==='date') return dateSerial(String(value));
 if (typeof value!=='number' || !Number.isFinite(value)) return null;
 if (type==='duration') return value/86400;
 if (type==='datetime') {
  const [hh,mm,ss]=h.clock(value).split(':').map(Number);
  return dateSerial(h.day(value))+(hh*3600+mm*60+ss)/86400;
 }
 return value;
}
function worksheet(data, context, helpers) {
 if(data.rows.length>1048571)throw Error('В выборке больше строк, чем помещается на лист Excel. Уточните фильтры реестра.');
 const {columns}=data, last=columnName(columns.length+1), lastRow=5+data.rows.length;
 const names=columns.map((_,i)=>columnName(i+2));
 const widths=columns.map(([, ,width],i)=>'<col min="'+(i+2)+'" max="'+(i+2)+'" width="'+width+'" customWidth="1"/>').join('');
 const cells = data.rows.map((row,i)=>{
  const rowNo=6+i;
  // Excel wraps long object names, legal references and lists of cadastral numbers.
  let lines=1;
  const values=columns.map(([key,,width,type='text'],j)=>{
   const value=row[key],style=styleIndex[type][i%2],ref=names[j]+rowNo;
   if(type!=='text'&&value!=null&&value!==''){
    const n=numericValue(value,type,helpers);
    if(Number.isFinite(n))return '<c r="'+ref+'" s="'+style+'"><v>'+n+'</v></c>';
   }
   if (value!=null) {
    const str=String(value);
    if(str.length>32767)throw Error('Текст в поле «'+columns[j][1]+'» превышает лимит Excel в 32 767 знаков.');
    const length=str.split(/\r?\n/).reduce((sum,part)=>sum+Math.max(1,Math.ceil(part.length/(width*.90))),0);
    lines=Math.max(lines,length);
   }
   return stringCell(ref,style,value);
  }).join('');
  return '<row r="'+rowNo+'" ht="'+Math.min(409,lines*15)+'" customHeight="1">'+values+'</row>';
 }).join('');
 const title=names.map((col,i)=>stringCell(col+'2',6,i===0?data.title:'')).join('');
 const header=columns.map(([,label],i)=>stringCell(names[i]+'5',15,label)).join('');
 return xmlHeader+'<worksheet xmlns="'+sheetNS+'"><sheetPr><tabColor rgb="'+(data.name==='Заключения'?'FF233F58':'FF176354')+'"/><pageSetUpPr fitToPage="1"/></sheetPr>'+
  '<dimension ref="A1:'+last+lastRow+'"/><sheetViews><sheetView showGridLines="0" workbookViewId="0">'+
  '<pane xSplit="2" ySplit="5" topLeftCell="C6" activePane="bottomRight" state="frozen"/><selection pane="bottomRight" activeCell="C6" sqref="C6"/></sheetView></sheetViews>'+
  '<sheetFormatPr defaultRowHeight="15"/><cols><col min="1" max="1" width="2.8" customWidth="1"/>'+widths+'</cols><sheetData>'+
  '<row r="2" ht="24" customHeight="1">'+title+'</row><row r="3" ht="19" customHeight="1">'+stringCell('B3',10,context)+'</row>'+
  '<row r="4" ht="6" customHeight="1"/><row r="5" ht="34" customHeight="1">'+header+'</row>'+cells+'</sheetData>'+
  '<autoFilter ref="B5:'+last+lastRow+'"/><mergeCells count="2"><mergeCell ref="B2:E2"/><mergeCell ref="B3:E3"/></mergeCells>'+
  '<pageMargins left=".25" right=".25" top=".4" bottom=".4" header=".2" footer=".2"/><pageSetup paperSize="8" orientation="landscape" fitToWidth="'+(columns.length>12?2:1)+'" fitToHeight="0"/></worksheet>';
}
function packageRelationships(parts) {
 return xmlHeader+'<Relationships xmlns="'+packageRel+'">'+parts.map(([id,type,target])=>
  '<Relationship Id="'+id+'" Type="'+officeRel+'/'+type+'" Target="'+target+'"/>').join('')+'</Relationships>';
}
export async function buildRegistryWorkbook({Zip,styles,cases,documents,referenceTime,helpers}) {
 const sheets=makeSheets(cases,documents,helpers,referenceTime);
 const context='ИС ИЦМ    /    '+helpers.day(referenceTime)+' '+helpers.clock(referenceTime)+' МСК';
 const zip=new Zip();
 const bookSheets=sheets.map((sheet,i)=>'<sheet name="'+escapeXml(sheet.name)+'" sheetId="'+(i+1)+'" r:id="rId'+(i+1)+'"/>').join('');
 const repeat=sheets.map((sheet,i)=>{
  const quoted="'"+sheet.name+"'";
  return '<definedName name="_xlnm.Print_Titles" localSheetId="'+i+'">'+
   escapeXml(quoted+'!$B:$B,'+quoted+'!$1:$5')+'</definedName>';
 }).join('');
 zip.file('xl/workbook.xml',xmlHeader+'<workbook xmlns="'+sheetNS+'" xmlns:r="'+officeRel+'"><bookViews><workbookView/></bookViews><sheets>'+bookSheets+'</sheets><definedNames>'+repeat+'</definedNames><calcPr calcMode="autoNoTable" iterate="1" iterateCount="100" iterateDelta="0.001"/></workbook>');
 zip.file('_rels/.rels',packageRelationships([['rId1','officeDocument','xl/workbook.xml']]));
 zip.file('xl/_rels/workbook.xml.rels',packageRelationships([...sheets.map((s,i)=>['rId'+(i+1),'worksheet','worksheets/sheet'+(i+1)+'.xml']),['rStyle','styles','styles.xml']]));
 zip.file('xl/styles.xml',styles);
 for(const [i,sheet] of sheets.entries())zip.file('xl/worksheets/sheet'+(i+1)+'.xml',worksheet(sheet,context,helpers));
 const main='application/vnd.openxmlformats-officedocument.spreadsheetml.';
 const overrides=[['/xl/workbook.xml','sheet.main'],['/xl/styles.xml','styles'],...sheets.map((s,i)=>['/xl/worksheets/sheet'+(i+1)+'.xml','worksheet'])];
 zip.file('[Content_Types].xml',xmlHeader+'<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/>'+overrides.map(([path,type])=>'<Override PartName="'+path+'" ContentType="'+main+type+'+xml"/>').join('')+'</Types>');
 return zip.generateAsync({type:'blob',compression:'DEFLATE',mimeType:main+'sheet'});
}
