const abbreviations=new Map([['db','dumbbell'],['bb','barbell'],['kb','kettlebell']]);
const nameTokens=value=>String(value||'').toLocaleLowerCase('en-US')
  .replace(/['’]s\b/g,'').replace(/['’]/g,'')
  .replace(/[^\p{L}\p{N}]+/gu,' ').trim().split(/\s+/).filter(Boolean)
  .flatMap(token=>abbreviations.has(token)?[abbreviations.get(token)]:[token])
  .map(token=>token.length>4&&token.endsWith('ies')?`${token.slice(0,-3)}y`:token.length>3&&/(?:s|x|z|ch|sh)es$/.test(token)?token.slice(0,-2):token.length>2&&token.endsWith('s')&&!/(?:ss|us|is)$/.test(token)?token.slice(0,-1):token);
export const normalizedExerciseName=value=>nameTokens(value).sort().join(' ');
export function mentionedExercises(question,library){
  const words=String(question).toLocaleLowerCase('en-US').match(/[\p{L}\p{N}'’]+/gu)||[];
  const names=new Map();
  for(const exercise of library){const key=normalizedExerciseName(exercise.name);names.set(key,[...(names.get(key)||[]),exercise]);}
  const hits=[];
  for(let i=0;i<words.length;i++)for(let n=1;n<=Math.min(8,words.length-i);n++)
    for(const exercise of names.get(normalizedExerciseName(words.slice(i,i+n).join(' ')))||[])hits.push({exercise,start:i,end:i+n});
  const selected=hits.filter(h=>!hits.some(other=>other.start<=h.start&&other.end>=h.end&&(other.start<h.start||other.end>h.end)));
  return [...new Map(selected.map(h=>[h.exercise.id,h.exercise])).values()];
}
