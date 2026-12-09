export function parseGeneratedExperience(content){
 if(typeof content!=='string')throw new Error('No model output');
 const text=content.trim();
 const ticks=String.fromCharCode(96,96,96);
 const fence=text.startsWith(ticks)&&text.endsWith(ticks);
 const body=fence?text.slice(text.indexOf('\n')+1,-3).trim():text;
 try{return JSON.parse(body)}catch{}
 const start=body.search(/<!doctype\s+html|<html[\s>]/i);
 const end=body.toLowerCase().lastIndexOf('</html>');
 if(start>=0&&end>start){
   const html=body.slice(start,end+7);
   const title=html.match(/<title[^>]*>([^<]{1,120})<\/title>/i)?.[1]?.trim()||'Generated experience';
   return {title,html};
 }
 throw new Error('Model did not return valid JSON or a complete HTML document');
}
