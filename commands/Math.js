const math = require('mathjs');
const nums = c => {
  const a = c.text.trim().split(/[\s,]+/).map(Number);
  if (!c.text || a.some(n => !Number.isFinite(n))) throw new Error('Provide finite numbers separated by spaces.');
  return a;
};
const integer = (n, max = 1000000) => { if (!Number.isInteger(n) || n < 0 || n > max) throw new Error(`Use an integer from 0 to ${max}.`); return n; };
const positive = n => { if (!(n > 0)) throw new Error('Value must be positive.'); return n; };
const expression = s => {
  if (!s || s.length > 200) throw new Error('Provide an expression up to 200 characters.');
  const node = math.parse(s);
  node.traverse(n => {
    if (!['OperatorNode','ParenthesisNode','ConstantNode','FunctionNode','SymbolNode'].includes(n.type)) throw new Error('Unsupported expression.');
    if (n.type === 'SymbolNode' && !['pi','e','sqrt','abs','sin','cos','tan','log','round','floor','ceil','min','max'].includes(n.name)) throw new Error('Unsupported symbol.');
    if (n.type === 'OperatorNode' && !['+','-','*','/','^','%'].includes(n.op)) throw new Error('Unsupported operator.');
    if (n.type === 'ConstantNode' && typeof n.value !== 'number') throw new Error('Numbers only.');
  });
  const value = node.evaluate();
  if (typeof value !== 'number' || !Number.isFinite(value)) throw new Error('Result is not a finite real number.');
  return value;
};
const roman = n => {
  integer(n,3999); positive(n); let out='';
  for (const [v,s] of [[1000,'M'],[900,'CM'],[500,'D'],[400,'CD'],[100,'C'],[90,'XC'],[50,'L'],[40,'XL'],[10,'X'],[9,'IX'],[5,'V'],[4,'IV'],[1,'I']]) while(n>=v) { out+=s; n-=v; }
  return out;
};
const operations = {
  percent: ([a,b]) => a / positive(b) * 100,
  percentof: ([p,n]) => p*n/100,
  percentchange: ([a,b]) => (b-a)/positive(a)*100,
  discount: ([n,p]) => n*(1-p/100), tip: ([n,p]) => n*p/100, vat: ([n,p]) => n*(1+p/100),
  interest: ([p,r,y]) => p*r*y/100,
  compound: ([p,r,y,n=12]) => p*(1+r/100/positive(n))**(positive(n)*y),
  emi: ([p,r,m]) => { positive(m); const i=r/1200; return i===0 ? p/m : p*i*(1+i)**m/((1+i)**m-1); },
  split: ([n,p]) => n/positive(p), profit: ([cost,sale]) => `Profit: ${sale-cost}; margin: ${(sale-cost)/positive(sale)*100}%`,
  circle: ([r]) => `Area: ${Math.PI*r*r}; circumference: ${2*Math.PI*positive(r)}`,
  area: ([w,h]) => positive(w)*positive(h), volume: ([w,h,d]) => positive(w)*positive(h)*positive(d),
  pythagoras: ([a,b]) => Math.hypot(a,b),
  quadratic: ([a,b,c]) => { if(a===0) throw new Error('a must not be zero.'); const d=b*b-4*a*c; return d<0 ? 'No real roots' : [(-b+Math.sqrt(d))/(2*a),(-b-Math.sqrt(d))/(2*a)].join(', '); },
  fibonacci: ([n]) => { integer(n,200); let a=0n,b=1n; for(let i=0;i<n;i++) [a,b]=[b,a+b]; return a.toString(); },
  prime: ([n]) => { integer(n); if(n<2) return false; for(let i=2;i*i<=n;i++) if(n%i===0) return false; return true; },
  primefactors: ([n]) => { integer(n); positive(n); const out=[]; for(let i=2;i*i<=n;i++) while(n%i===0) {out.push(i);n/=i;} if(n>1)out.push(n); return out.join(' × ') || 'None'; },
  factorial: ([n]) => {integer(n,200); let v=1n; for(let i=2;i<=n;i++)v*=BigInt(i);return v.toString();},
  gcd: a => math.gcd(...a.map(n=>integer(n))), lcm: a => math.lcm(...a.map(n=>integer(n))),
  sqrt: ([n]) => Math.sqrt(n), power: ([a,b]) => a**b, sum: a => math.sum(a), average: a => math.mean(a), median: a => math.median(a),
  roman: ([n]) => roman(n), numwords: ([n]) => { integer(n,999); const ones=['zero','one','two','three','four','five','six','seven','eight','nine','ten','eleven','twelve','thirteen','fourteen','fifteen','sixteen','seventeen','eighteen','nineteen']; const tens=['','','twenty','thirty','forty','fifty','sixty','seventy','eighty','ninety']; const f=x=>x<20?ones[x]:tens[Math.floor(x/10)]+(x%10?'-'+ones[x%10]:''); return n<100?f(n):ones[Math.floor(n/100)]+' hundred'+(n%100?' '+f(n%100):''); },
  tobin: ([n]) => integer(n).toString(2), tohex: ([n]) => integer(n).toString(16), tooct: ([n]) => integer(n).toString(8),
  bmi: ([kg,cm]) => kg/(positive(cm)/100)**2,
  bmr: ([kg,cm,age,sex=1]) => 10*kg+6.25*cm-5*age+(sex===1?5:-161), water: ([kg]) => positive(kg)*35+' ml/day'
};
const counts = {percent:2,percentof:2,percentchange:2,discount:2,tip:2,vat:2,interest:3,compound:3,emi:3,split:2,profit:2,area:2,volume:3,pythagoras:2,quadratic:3,power:2,bmi:2,bmr:3};
const commands = Object.entries(operations).map(([name,fn])=>({name,execute:async c=>{const a=nums(c); if(a.length<(counts[name]||1)) throw new Error(`Provide ${counts[name]} numbers.`); const r=fn(a); if(typeof r==='number'&&!Number.isFinite(r)) throw new Error('Result is not finite.'); return c.reply(String(r));}}));
commands.unshift({name:'calculator',aliases:['calc'],execute:c=>c.reply(String(expression(c.text)))});
for(const [name,base] of [['frombin',2],['fromhex',16]]) commands.push({name,execute:c=>{const re=base===2?/^[01]+$/:/^[0-9a-f]+$/i;if(!re.test(c.text))throw new Error('Invalid number.');return c.reply(String(parseInt(c.text,base)));}});
module.exports={category:'Math',commands,expression};
