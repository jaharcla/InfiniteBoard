const study=/\b(study|exam|course|lecture|textbook|practice|quiz|flashcards?|learn|understand|biology|anatomy|kinesiology|biomechanics|chemistry|physics|mathematics|organic chemistry)\b/i;
const science=/\b(science|biology|anatomy|kinesiology|biomechanics|chemistry|physics|mathematics|equation|molecule|cellular respiration|gait cycle|graph|data)\b/i;

const studySkill="When a request involves learning or exam preparation, teach through the user's goal rather than a fixed lesson template. Prefer active recall and specific feedback when practice is useful. Persist answers, completion, and missed concepts through window.board.ready and window.board.save; preserve unrelated state keys during revisions. Cite supplied evidence with its filename and page or section when available, and label outside information separately. Never claim that a learner understands something based only on opening or viewing it.";
const scienceSkill="For scientific or mathematical content, use the available mathjs, D3, Three.js, and SVG primitives only where they improve understanding. Label axes, units, scales, assumptions, and uncertainty. Controls must change the underlying calculation and rendered result. Do not invent empirical measurements or molecular geometry; mark illustrative models and ground factual structures in retrieved sources. Prefer a clear, accessible diagram over decoration.";
export function selectBuildSkills({prompt='',previous=null}={}){
 const text=String(prompt);
 const selected=[];
 if(study.test(text))selected.push(studySkill);
 if(science.test(text))selected.push(scienceSkill);
 return selected.join('\n\n');
}
