// A design like one from save_artifact. No sample transactions in the design.
export const tracker = {
  title: 'Monthly spending',
  description: 'Track expenses by category and see what’s left of a €1,200 monthly budget.',
  collections: [{ name: 'expenses', label: 'Expenses', fields: [
    { name: 'name', type: 'text', label: 'Description' },
    { name: 'amount', type: 'number', label: 'Amount in EUR' },
    { name: 'category', type: 'choice', label: 'Category', options: ['Food', 'Transport', 'Home', 'Leisure'] },
    { name: 'date', type: 'date', label: 'Date' },
  ] }],
  html: `<style>
  *{box-sizing:border-box}body{font-variant-numeric:tabular-nums}button,select{cursor:pointer;font:inherit;color:inherit}
  .top,.row,.title,.legend{display:flex;align-items:center;justify-content:space-between;gap:12px}
  .top{margin:0 40px 18px 0}.top select{border:0;background:var(--background);font-size:17px;font-weight:650}
  .top button{border:0;background:var(--primary);color:var(--primary-foreground);border-radius:25px;padding:10px 17px;font-weight:600}
  .grid{display:grid;grid-template-columns:1fr 1fr;gap:16px}
  section{border:1px solid var(--border);border-radius:19px;padding:23px;background:var(--card)}
  .budget{background:#113f3d;color:#fff;display:flex;flex-direction:column;justify-content:center;position:relative;overflow:hidden}
  .budget:before{content:'';position:absolute;inset:-130px -80px auto auto;width:270px;height:270px;border:1px solid #ffffff20;border-radius:50%;box-shadow:0 0 0 25px #ffffff08,0 0 0 55px #ffffff08,0 0 0 85px #ffffff08}
  .budget strong{font-size:42px;letter-spacing:-.04em;line-height:1.28;margin:5px 0 22px}
  .budget small{color:#c6e8df;font-size:14px}.track{background:#ffffff30;height:8px;overflow:hidden;border-radius:8px;margin-bottom:12px}
  #bar{height:100%;background:#a1edc9;border-radius:8px}
  h3{margin:0;font-size:17px;font-weight:650;letter-spacing:-.02em}
  .breakdown{display:flex;align-items:center;gap:25px;margin-top:18px}
  .ring{border-radius:50%;display:grid;place-items:center;width:120px;height:120px;flex-shrink:0}
  .ring b{width:74%;height:74%;display:grid;place-content:center;background:var(--card);border-radius:50%;font-size:21px}
  #list{flex:1}.legend{gap:7px;margin:9px 0;font-size:13px}.dot{height:9px;width:9px;border-radius:3px}
  .legend b{margin-left:auto;font-weight:600}
  .activity{margin-top:16px;padding-bottom:7px}.title{margin-bottom:10px}.title span,small{color:var(--muted-foreground)}
  .row{background:none;border:none;width:100%;padding:12px 0;text-align:left;border-top:1px solid var(--border)}
  .row:hover{background:var(--muted)}.row span{flex:1;overflow-wrap:anywhere;font-weight:600}.row small{display:block;font-weight:400;font-size:12px}
  i{width:35px;height:35px;display:grid;place-items:center;border-radius:12px;font-style:normal;font-weight:700}
  .empty{color:var(--muted-foreground);text-align:center;padding:24px 0 30px}
  @media(max-width:740px){.grid{grid-template-columns:1fr;gap:12px}.budget strong{font-size:34px;margin-bottom:14px}section{padding:16px}.top{margin-bottom:12px;gap:4px}.top select{font-size:15px}.top button{font-size:13px;padding:9px 12px}.breakdown{gap:16px;margin-top:7px}.ring{width:96px;height:96px}.legend{margin:6px 0}.activity{margin-top:12px}.budget small{font-size:12px}}
  </style>
  <div class="top"><select aria-label="Month"></select><button id="add">＋ Add expense</button></div>
  <div class="grid"><section class="budget"><small id="left">Available to spend</small><strong></strong><div class="track"><div id="bar"></div></div><small id="spent"></small></section>
  <section><h3>By category</h3><div class="breakdown"><div class="ring"><b></b></div><div id="list"></div></div></section></div>
  <section class="activity"><div class="title"><h3>Recent expenses</h3><span></span></div><div id="rows"></div></section>
  <script>
  const all=window.artifact.records.expenses, budget=120000, colors={Food:'#23ad89',Transport:'#7184e4',Home:'#e4a449',Leisure:'#d57a98'};
  const money=n=>new Intl.NumberFormat('en-IE',{style:'currency',currency:'EUR'}).format(n/100);
  const el=s=>document.querySelector(s), month=el('select'), today=new Date();
  const current=today.getFullYear()+'-'+String(today.getMonth()+1).padStart(2,'0');
  for(const key of [...new Set([current,...all.map(r=>r.values.date.slice(0,7))])].sort().reverse()){
    month.add(new Option(new Date(key+'-01T12:00:00').toLocaleString('en',{month:'long',year:'numeric'}),key));
  }
  month.value=current;
  el('#add').onclick=()=>window.artifact.storage.add('expenses',month.value===current?{}:{date:month.value+'-01'});
  function draw(){
    const expenses=all.filter(r=>r.values.date.startsWith(month.value)).sort((a,b)=>b.values.date.localeCompare(a.values.date));
    const sums=Object.fromEntries(Object.keys(colors).map(k=>[k,0]));
    for(const r of expenses)sums[r.values.category]+=Math.round(100*r.values.amount);
    const total=Object.values(sums).reduce((a,b)=>a+b,0), ratio=Math.round(100*total/budget);
    el('#left').textContent=total>budget?'Over budget':'Available to spend';
    el('strong').textContent=money(Math.abs(budget-total));el('#bar').style.width=Math.max(0,Math.min(100,ratio))+'%';
    el('#spent').textContent=money(total)+' spent of '+money(budget);
    el('.ring b').textContent=ratio+'%';el('#list').replaceChildren();el('#rows').replaceChildren();
    let at=0,stops=[];
    for(const [k,v] of Object.entries(sums)){
      const end=at+(total?100*v/total:0);
      stops.push(colors[k]+' '+at+'% '+end+'%');at=end;
      const line=document.createElement('div'); line.className='legend';
      line.innerHTML='<div class="dot"></div><span></span><b></b>';
      line.firstChild.style.background=colors[k];line.children[1].textContent=k;line.lastChild.textContent=money(v);el('#list').append(line);
    }
    el('.ring').style.background=total?'conic-gradient('+stops.join(',')+')':'var(--border)';
    el('.title span').textContent=expenses.length+' total';
    if(!expenses.length)el('#rows').innerHTML='<div class="empty">Add your first expense to start tracking.</div>';
    for(const r of expenses.slice(0,12)){
      const v=r.values,b=document.createElement('button');b.className='row';
      b.innerHTML='<i></i><span></span><b></b>';b.firstChild.style.background=colors[v.category]+'25';b.firstChild.style.color=colors[v.category];b.firstChild.textContent=v.category[0];
      b.children[1].textContent=v.name;
      const info=document.createElement('small');info.textContent=v.category+' · '+new Date(v.date+'T12:00:00').toLocaleDateString('en-GB',{day:'numeric',month:'short'});b.children[1].append(info);
      b.lastChild.textContent=money(Math.round(100*v.amount));b.onclick=()=>window.artifact.storage.edit('expenses',r.id);el('#rows').append(b);
    }
  }
  month.onchange=draw;draw();
  </script>`,
}
