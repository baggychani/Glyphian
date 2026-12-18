import {readFileSync,writeFileSync} from 'node:fs';
import {table} from './hangul.mjs';
const path = name => new URL(name, import.meta.url);
const read = name => readFileSync(path(name),'utf8').replaceAll('\r\n','\n').trim();
const blocks = name => read(name).split('\n---\n')[0].trim().split(/\n\n+/);
const a = blocks('hangul.md'), b = blocks('README.md');
const inline = s => s.replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replace(/\*\*(.*?)\*\*/g,'<strong>$1</strong>').replaceAll('\\*','*');
const refs = {
  consonants: { '그림 참고': [1,'consonants'], '도표 참고': [2,'consonants-table'] },
  positions: { '도표 참고': [3,'positions-table'] },
  vowels: { '그림 참조': [4,'vowels'], '그림 참고': [5,'vowels-table'] },
  blocks: { '도표 참고': [6,'blocks-table'] },
  outlines: { '도표 참고': [7,'outlines-table'] }
};
function render(s, part) {
  if(s.startsWith('|')) return table(s,inline,read).replace('<table>', '<table id="fig-hangul-'+part+'-table" aria-labelledby="caption-'+part+'">');
  if(s.startsWith('![')){
    const imgs = Array.from(s.matchAll(/!\[(.*?)\]\((.*?)\)/g),([,alt,file])=>{
      const key=file.slice(8,-4).replaceAll('/','-');
      return '<figure id="fig-'+key+'"><div class="plate">'+read(file)+'</div><figcaption><div>'+inline(alt)+'</div><button type="button" data-save="'+key+'" aria-label="'+inline(alt)+' SVG 저장">↓ SVG</button></figcaption></figure>';
    });
    return imgs.length===1?imgs[0]:'<div class="figures'+(imgs.length===3?' triple':'')+'">'+imgs.join('\n')+'</div>';
  }
  if(/^#+ 2-/.test(s)) return s.replace(/^#+ (2-\d) (.+)$/,'<h2><span>$1</span>$2</h2>');
  if(s.startsWith('#')){
    const n=Math.max(3,s.indexOf(' '));
    return '<h'+n+'>'+inline(s.slice(s.indexOf(' ')+1))+'</h'+n+'>';
  }
  if(/^\*\*.*\*\*$/.test(s)) return '<p class="caption" id="caption-'+part+'">'+inline(s)+'</p>';
  let text = part ? inline(s).replace(/그림 (\d+)/g, '<a href="#fig-'+part+'-$1">그림 $1</a>') : inline(s);
  for (const [original,[number,target]] of Object.entries(refs[part] || {})) {
    text = text.replace(original, '<a href="#fig-hangul-'+target+'" data-original="'+original+'">그림 '+number+'</a> '+original.slice(-2));
  }
  return '<p class="transcript">'+text+'</p>';
}
const groups = (source,starts,ids) => starts.map((start,i)=>{
  const id = ids[i];
  const part = id.startsWith('topic-') ? id.split('-')[1] : id;
  return '<section id="'+id+'">\n'+source.slice(start,starts[i+1]).map(block=>render(block,part)).join('\n')+'\n</section>';
}).join('\n');
const ids = ['opening','parts','consonants','positions','vowels','vowel-position','syllables','blocks','outlines','stems'];
const topics = ['1-1','1-2','1-3','1-4','2-1','2-2','2-3'].map(x=>'topic-'+x);
const links = (ids,labels) => ids.map((id,i)=>'<a href="#'+id+'">'+labels[i]+'</a>').join('\n');
const nav='<nav><b>2-1　한글의 글자꼴</b>'+links(ids,['한글의 글자꼴','1) 쪽자의 분류','가. 닿자','닿자의 모임자리','나. 홀자','홀자의 모임자리','2) 날글자의 분류','가. 모임꼴','나. 모양','다. 줄기 수'])+'<b>2-2　글자 표현의 기본</b>'+links(topics,['1) 도형의 크기와 균형','굵기의 착시','시각 삭제와 크기 조정','그림 7·8','2) 도형의 배열과 균형','그림 4·5','그림 6·7'])+'</nav>';
const main='<main>\n<article id="hangul">\n'+groups(a,[1,3,5,13,17,23,25,27,31,35],ids)+'\n</article>\n<article id="balance">\n<div class="chapter">'+render(b[0])+render(b[1])+'</div>\n<div class="topics">'+groups(b,[2,5,7,9,11,14,16],topics)+'</div>\n</article>\n</main>';
const css='<style id="transcript-css">h4,h5{font-size:1.1em;margin:1.25em 0 .5em}.caption{text-align:center;font-size:.9em}td svg[aria-label]{width:100%;max-width:144px;display:block}#outlines .grouping{font-size:.85em}#outlines th{min-width:0}@media screen and (max-width:760px){#outlines .grouping{grid-column:2/4}.figures.triple{grid-template-columns:1fr}}@media print{#outlines .sample svg{height:55px}.transcript{break-inside:auto}}</style>';
const html=read('index.html')
 .replace(/<title>.*?<\/title>/,'<title>2장 한글 글자표현의 기본편 · Glyphian</title>')
 .replace(/(?:<div class="kicker">[^<]*<\/div>)?<header>[\s\S]*?<\/header>/,'<header><h1>'+a[0].slice(5)+'</h1></header>')
 .replace(/<nav>[\s\S]*?<\/nav>/,()=>nav)
 .replace(/<main>[\s\S]*?<\/main>/,()=>main)
 .replace(/<footer>[\s\S]*?<\/footer>/,'<footer>22–27쪽 전사본 · 도해는 다시 그렸으며 25쪽의 줄기 수 분류표 두 개는 생략했다.</footer>')
 .replace(/<style id="transcript-css">.*?<\/style>/,'').replace('</head>',css+'</head>');
const prose=[...a,...b].filter(s=>!/^([#!|]|\*\*.*\*\*$)/.test(s));
const plain = main.replace(/<a href="#fig-hangul-[^"]+" data-original="([^"]+)">그림 \d+<\/a> (참고|참조)/g,'$1').replace(/<a href="#fig-[^"]+">([^<]+)<\/a>/g,'$1');
const captions = [...main.split('<article id="balance">')[0].matchAll(/(?:<figcaption><div>|<p class="caption"[^>]*><strong>)그림 (\d+)/g)];
if(captions.map(m=>m[1]).join(',') !== '1,2,3,4,5,6,7') throw Error('2-1 그림 또는 표 번호 누락');
if(!prose.every(s=>plain.includes('<p class="transcript">'+inline(s)+'</p>')) || (main.match(/data-save=/g)||[]).length!==27) throw Error('본문 또는 도해 누락');
writeFileSync(path('index.html'),html+'\n');
console.log(prose.length+'개 본문 문단, 도해 27개 반영');
