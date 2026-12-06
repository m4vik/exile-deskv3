import {compareItems} from '../shared/itemComparison';

export function ItemComparison({baseline,candidate,title='Compared with the pinned item'}:{baseline:string;candidate:string;title?:string}){
 const rows=compareItems(baseline,candidate);
 function value(n:number|undefined,suffix:string,delta=false){
  if(n===undefined)return '—';
  return (delta&&n>0?'+':'')+n.toLocaleString('en-US',{maximumFractionDigits:4})+suffix;
 }
 return <section>
  <h2>{title}</h2>
  {rows.length?<table className="item-differences"><thead><tr><th>Stat</th><th>Pinned</th><th>Current</th><th>Difference</th></tr></thead><tbody>
   {rows.map(row=><tr key={row.key}>
    <td>{row.label}</td><td>{value(row.before,row.percent?'%':'')}</td><td>{value(row.after,row.percent?'%':'')}</td>
    <td>{value(row.before===undefined||row.after===undefined?undefined:row.after-row.before,row.percent?' pp':'',true)}</td>
   </tr>)}
  </tbody></table>:<p>No recognised numeric stats in the text of these two items.</p>}
 </section>;
}
