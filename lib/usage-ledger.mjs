const tokenCount=value=>value!==undefined&&value!==null&&Number.isFinite(Number(value))?Number(value):null;

export function createUsageLedger(){
 const totals={requests:0,reportedRequests:0,unreportedRequests:0,incompleteRequests:0,promptReportedRequests:0,completionReportedRequests:0,totalReportedRequests:0,promptTokens:0,completionTokens:0,totalTokens:0,reasoningTokens:0};
 return {
  record(usage){
   totals.requests++;
   const prompt=tokenCount(usage?.prompt_tokens),completion=tokenCount(usage?.completion_tokens),total=tokenCount(usage?.total_tokens),reasoning=tokenCount(usage?.completion_tokens_details?.reasoning_tokens);
   if(prompt===null&&completion===null&&total===null){totals.unreportedRequests++;return}
   totals.reportedRequests++;
   if(prompt!==null){totals.promptReportedRequests++;totals.promptTokens+=prompt}
   if(completion!==null){totals.completionReportedRequests++;totals.completionTokens+=completion}
   if(total!==null){totals.totalReportedRequests++;totals.totalTokens+=total}
   else if(prompt!==null&&completion!==null){totals.totalReportedRequests++;totals.totalTokens+=prompt+completion}
   else totals.incompleteRequests++;
   if(reasoning!==null)totals.reasoningTokens+=reasoning;
  },
  snapshot(){const {requests,reportedRequests,unreportedRequests,incompleteRequests,promptReportedRequests,completionReportedRequests,totalReportedRequests}=totals;return {kind:'infiniteboard/usage@1',requests,reportedRequests,unreportedRequests,incompleteRequests,promptTokens:promptReportedRequests?totals.promptTokens:null,completionTokens:completionReportedRequests?totals.completionTokens:null,totalTokens:totalReportedRequests?totals.totalTokens:null,reasoningTokens:reportedRequests?totals.reasoningTokens:null,complete:totalReportedRequests===requests}}
 };
}

export function mergeUsageSummaries(...values){
 const summaries=values.flat().filter(value=>value?.kind==='infiniteboard/usage@1');if(!summaries.length)return null;
 const sum=key=>summaries.reduce((total,value)=>total+(Number(value[key])||0),0),requests=sum('requests'),reportedRequests=sum('reportedRequests'),unreportedRequests=sum('unreportedRequests'),incompleteRequests=sum('incompleteRequests'),promptReportedRequests=sum('promptReportedRequests'),completionReportedRequests=sum('completionReportedRequests'),totalReportedRequests=summaries.reduce((n,value)=>n+(Number(value.totalReportedRequests)||((value.totalTokens!==null&&value.totalTokens!==undefined)?Number(value.reportedRequests)||0:0)),0);
 return {kind:'infiniteboard/usage@1',requests,reportedRequests,unreportedRequests,incompleteRequests,promptTokens:promptReportedRequests?sum('promptTokens'):null,completionTokens:completionReportedRequests?sum('completionTokens'):null,totalTokens:totalReportedRequests?sum('totalTokens'):null,reasoningTokens:reportedRequests?sum('reasoningTokens'):null,complete:totalReportedRequests===requests};
}
