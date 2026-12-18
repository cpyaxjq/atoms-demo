// Fallback code generator for when API is not available
export function generateFallbackCode(prompt) {
  const p = prompt.toLowerCase()
  if (p.includes('todo') || p.includes('待办')) return generateTodoApp()
  if (p.includes('dashboard') || p.includes('仪表') || p.includes('数据')) return generateDashboard()
  if (p.includes('calculator') || p.includes('计算器')) return generateCalculator()
  if (p.includes('landing') || p.includes('落地')) return generateLandingPage()
  if (p.includes('表单') || p.includes('form')) return generateForm()
  if (p.includes('计时') || p.includes('番茄') || p.includes('timer')) return generateTimer()
  return generateGenericApp(prompt)
}

function generateTodoApp() {
  return `<!DOCTYPE html>
<html lang="zh"><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Todo App</title><style>
*{margin:0;padding:0;box-sizing:border-box}
body{font-family:system-ui,sans-serif;background:#f0f0f5;min-height:100vh;display:flex;align-items:center;justify-content:center;padding:20px}
.app{background:#fff;border-radius:16px;box-shadow:0 4px 24px rgba(0,0,0,.08);width:480px;max-width:90vw;overflow:hidden}
.hd{background:linear-gradient(135deg,#6366f1,#8b5cf6);color:#fff;padding:24px}
.hd h1{font-size:24px;margin-bottom:4px}.hd p{font-size:14px;opacity:.8}
.ia{display:flex;gap:8px;padding:16px;border-bottom:1px solid #eee}
.ia input{flex:1;padding:10px 14px;border:1px solid #ddd;border-radius:8px;font-size:14px}
.ia button{padding:10px 20px;background:#6366f1;color:#fff;border:none;border-radius:8px;cursor:pointer;font-size:14px}
.fl{display:flex;gap:8px;padding:12px 16px}
.fb{padding:6px 14px;border:none;border-radius:20px;background:#f0f0f5;cursor:pointer;font-size:13px}
.fb.a{background:#6366f1;color:#fff}
.tl{list-style:none;max-height:400px;overflow-y:auto}
.ti{display:flex;align-items:center;gap:12px;padding:14px 16px;border-bottom:1px solid #f5f5f5}
.ti:hover{background:#f9f9f9}.ti.c .tx{text-decoration:line-through;opacity:.5}
.cb{width:20px;height:20px;border:2px solid #ddd;border-radius:6px;cursor:pointer;display:flex;align-items:center;justify-content:center;flex-shrink:0}
.ti.c .cb{background:#6366f1;border-color:#6366f1;color:#fff}
.tx{flex:1;font-size:14px}.dl{color:#ef4444;cursor:pointer;opacity:0;transition:.2s;background:none;border:none;font-size:18px}
.ti:hover .dl{opacity:1}.em{text-align:center;padding:40px;color:#999;font-size:14px}
</style></head><body>
<div class="app"><div class="hd"><h1>📝 待办事项</h1><p>管理你的日常任务</p></div>
<div class="ia"><input id="ti" placeholder="添加新任务..." onkeypress="if(event.key==='Enter')add()"><button onclick="add()">添加</button></div>
<div class="fl"><button class="fb a" onclick="sf('all',this)">全部</button><button class="fb" onclick="sf('active',this)">进行中</button><button class="fb" onclick="sf('completed',this)">已完成</button></div>
<ul class="tl" id="tl"></ul></div>
<script>
let t=JSON.parse(localStorage.getItem('todos')||'[]'),f='all'
function sv(){localStorage.setItem('todos',JSON.stringify(t))}
function add(){const i=document.getElementById('ti'),x=i.value.trim();if(!x)return;t.push({id:Date.now(),text:x,completed:false});i.value='';sv();rn()}
function tg(id){const x=t.find(x=>x.id===id);x.completed=!x.completed;sv();rn()}
function dl(id){t=t.filter(x=>x.id!==id);sv();rn()}
function sf(v,b){f=v;document.querySelectorAll('.fb').forEach(x=>x.classList.remove('a'));b.classList.add('a');rn()}
function rn(){const l=document.getElementById('tl');let g=t;if(f==='active')g=t.filter(x=>!x.completed);if(f==='completed')g=t.filter(x=>x.completed);if(!g.length){l.innerHTML='<li class="em">暂无任务</li>';return}l.innerHTML=g.map(x=>'<li class="ti'+(x.completed?' c':'')+'"><div class="cb" onclick="tg('+x.id+')">'+(x.completed?'✓':'')+'</div><span class="tx">'+x.text+'</span><button class="dl" onclick="dl('+x.id+')">×</button></li>').join('')}
rn()
</script></body></html>`
}

function generateDashboard() {
  return `<!DOCTYPE html>
<html lang="zh"><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Dashboard</title><style>
*{margin:0;padding:0;box-sizing:border-box}
body{font-family:system-ui,sans-serif;background:#0f0f14;color:#e2e8f0;min-height:100vh;padding:24px}
.hd h1{font-size:24px;font-weight:700}.hd p{color:#94a3b8;font-size:14px}
.cd{display:grid;grid-template-columns:repeat(auto-fit,minmax(220px,1fr));gap:16px;margin-bottom:24px}
.c{background:#18181f;border-radius:12px;padding:20px;border:1px solid #282834}
.c .lb{color:#94a3b8;font-size:13px;margin-bottom:8px}.c .vl{font-size:28px;font-weight:700}
.c .ch{font-size:13px;margin-top:4px}.c .ch.up{color:#22c55e}.c .ch.dn{color:#ef4444}
.ca{display:grid;grid-template-columns:2fr 1fr;gap:16px;margin-bottom:24px}
.cb{background:#18181f;border-radius:12px;padding:20px;border:1px solid #282834}
.cb h3{font-size:16px;margin-bottom:16px}
.bc{display:flex;align-items:flex-end;gap:12px;height:200px}
.br{flex:1;background:linear-gradient(180deg,#6366f1,#8b5cf6);border-radius:6px 6px 0 0;position:relative}
.br span{position:absolute;bottom:-24px;left:50%;transform:translateX(-50%);font-size:11px;color:#94a3b8}
table{width:100%;border-collapse:collapse}
th,td{text-align:left;padding:12px 16px;border-bottom:1px solid #282834;font-size:13px}
th{color:#94a3b8;font-weight:600}
.st{padding:4px 10px;border-radius:20px;font-size:11px;font-weight:600}
.st.a{background:#22c55e20;color:#22c55e}.st.p{background:#f59e0b20;color:#f59e0b}.st.d{background:#6366f120;color:#6366f1}
</style></head><body>
<div class="hd"><h1>📊 数据仪表盘</h1><p>实时业务数据概览</p></div>
<div class="cd">
<div class="c"><div class="lb">总用户数</div><div class="vl">12,847</div><div class="ch up">↑ 12.5%</div></div>
<div class="c"><div class="lb">活跃用户</div><div class="vl">3,294</div><div class="ch up">↑ 8.2%</div></div>
<div class="c"><div class="lb">总收入</div><div class="vl">¥89,432</div><div class="ch up">↑ 23.1%</div></div>
<div class="c"><div class="lb">转化率</div><div class="vl">4.7%</div><div class="ch dn">↓ 0.3%</div></div>
</div>
<div class="ca">
<div class="cb"><h3>周访问量趋势</h3><div class="bc">
<div class="br" style="height:60%"><span>周一</span></div><div class="br" style="height:80%"><span>周二</span></div>
<div class="br" style="height:45%"><span>周三</span></div><div class="br" style="height:90%"><span>周四</span></div>
<div class="br" style="height:70%"><span>周五</span></div><div class="br" style="height:100%"><span>周六</span></div>
<div class="br" style="height:55%"><span>周日</span></div></div></div>
<div class="cb"><h3>用户分布</h3>
<div style="display:flex;align-items:center;justify-content:center;padding:20px">
<svg viewBox="0 0 100 100" style="width:160px;height:160px">
<circle cx="50" cy="50" r="40" fill="none" stroke="#282834" stroke-width="20"/>
<circle cx="50" cy="50" r="40" fill="none" stroke="#6366f1" stroke-width="20" stroke-dasharray="125 251" transform="rotate(-90 50 50)"/>
<circle cx="50" cy="50" r="40" fill="none" stroke="#8b5cf6" stroke-width="20" stroke-dasharray="75 251" stroke-dashoffset="-125" transform="rotate(-90 50 50)"/>
</svg></div></div></div>
<div class="cb"><h3>最近订单</h3>
<table><thead><tr><th>订单号</th><th>客户</th><th>金额</th><th>状态</th></tr></thead>
<tbody>
<tr><td>#1001</td><td>张三</td><td>¥299</td><td><span class="st a">进行中</span></td></tr>
<tr><td>#1002</td><td>李四</td><td>¥599</td><td><span class="st d">已完成</span></td></tr>
<tr><td>#1003</td><td>王五</td><td>¥129</td><td><span class="st p">待处理</span></td></tr>
</tbody></table></div>
</body></html>`
}

function generateCalculator() {
  return `<!DOCTYPE html>
<html lang="zh"><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Calculator</title><style>
*{margin:0;padding:0;box-sizing:border-box}
body{font-family:system-ui,sans-serif;background:#1a1a2e;min-height:100vh;display:flex;align-items:center;justify-content:center}
.cc{background:#16213e;border-radius:20px;padding:24px;width:320px;box-shadow:0 8px 32px rgba(0,0,0,.3)}
.dp{background:#0f3460;border-radius:12px;padding:20px;margin-bottom:16px;text-align:right}
.dp .pv{color:#a0a0b0;font-size:14px;min-height:20px}.dp .cr{color:#fff;font-size:36px;font-weight:600;min-height:45px}
.bn{display:grid;grid-template-columns:repeat(4,1fr);gap:10px}
button{padding:18px;border:none;border-radius:12px;font-size:20px;cursor:pointer;transition:all .15s;font-family:inherit}
button:hover{transform:scale(.95)}
.nm{background:#1a1a3e;color:#fff}.op{background:#6366f1;color:#fff}
.fn{background:#2a2a4e;color:#a0a0b0;font-size:16px}.eq{background:linear-gradient(135deg,#6366f1,#8b5cf6);color:#fff}
.cl{background:#ef4444;color:#fff}
</style></head><body>
<div class="cc"><div class="dp"><div class="pv" id="pv"></div><div class="cr" id="cr">0</div></div>
<div class="bn">
<button class="cl" onclick="ca()">C</button><button class="fn" onclick="dl()">DEL</button>
<button class="fn" onclick="io('%')">%</button><button class="fn" onclick="io('/')">÷</button>
<button class="nm" onclick="in_('7')">7</button><button class="nm" onclick="in_('8')">8</button>
<button class="nm" onclick="in_('9')">9</button><button class="fn" onclick="io('*')">×</button>
<button class="nm" onclick="in_('4')">4</button><button class="nm" onclick="in_('5')">5</button>
<button class="nm" onclick="in_('6')">6</button><button class="fn" onclick="io('-')">−</button>
<button class="nm" onclick="in_('1')">1</button><button class="nm" onclick="in_('2')">2</button>
<button class="nm" onclick="in_('3')">3</button><button class="fn" onclick="io('+')">+</button>
<button class="nm" onclick="in_('0')" style="grid-column:span 2">0</button>
<button class="nm" onclick="in_('.')">.</button><button class="eq" onclick="calc()">=</button>
</div></div>
<script>
let c='0',p='',o=null
const dc=document.getElementById('cr'),dp=document.getElementById('pv')
function up(){dc.textContent=c;dp.textContent=p+(o?' '+o:'')}
function in_(n){if(c==='0'&&n!=='.')c=n;else c+=n;up()}
function io(x){if(o)calc();p=c;o=x;c='0';up()}
function calc(){if(!o||!p)return;let a=parseFloat(p),b=parseFloat(c),r=0
if(o==='+')r=a+b;if(o==='-')r=a-b;if(o==='*')r=a*b;if(o==='/')r=b!==0?a/b:0;if(o==='%')r=a%b
c=String(Math.round(r*1e10)/1e10);p='';o=null;up()}
function ca(){c='0';p='';o=null;up()}
function dl(){c=c.length>1?c.slice(0,-1):'0';up()}
</script></body></html>`
}

function generateLandingPage() {
  return `<!DOCTYPE html>
<html lang="zh"><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Landing Page</title><style>
*{margin:0;padding:0;box-sizing:border-box}
body{font-family:system-ui,sans-serif;background:#fafafa;color:#1a1a2e}
.hero{background:linear-gradient(135deg,#667eea33,#764ba233);padding:80px 24px;text-align:center}
.hero h1{font-size:48px;font-weight:800;margin-bottom:16px;background:linear-gradient(135deg,#6366f1,#8b5cf6);-webkit-background-clip:text;-webkit-text-fill-color:transparent}
.hero p{font-size:18px;color:#64748b;max-width:600px;margin:0 auto 32px}
.btn{display:inline-block;padding:14px 32px;background:linear-gradient(135deg,#6366f1,#8b5cf6);color:#fff;border-radius:12px;text-decoration:none;font-size:16px;font-weight:600;transition:transform .2s}
.btn:hover{transform:translateY(-2px)}
.feat{display:grid;grid-template-columns:repeat(auto-fit,minmax(280px,1fr));gap:24px;max-width:1000px;margin:64px auto;padding:0 24px}
.fc{background:#fff;border-radius:16px;padding:32px;box-shadow:0 2px 12px rgba(0,0,0,.06);transition:transform .2s}
.fc:hover{transform:translateY(-4px)}
.fc .ic{font-size:40px;margin-bottom:16px}.fc h3{font-size:20px;margin-bottom:8px}.fc p{color:#64748b;font-size:14px;line-height:1.6}
.cta{background:#1a1a2e;color:#fff;text-align:center;padding:64px 24px;margin-top:64px}
.cta h2{font-size:32px;margin-bottom:16px}.cta p{color:#94a3b8;margin-bottom:32px}
</style></head><body>
<div class="hero"><h1>Build Amazing Apps</h1><p>用AI驱动的代码生成平台，让创意瞬间变为现实</p><a href="#" class="btn">立即开始</a></div>
<div class="feat">
<div class="fc"><div class="ic">⚡</div><h3>极速生成</h3><p>只需描述需求，AI即可生成完整代码，秒级响应</p></div>
<div class="fc"><div class="ic">🎨</div><h3>精美设计</h3><p>内置现代化UI模板，自动适配深色和浅色主题</p></div>
<div class="fc"><div class="ic">📦</div><h3>项目管理</h3><p>自动保存历史项目，支持搜索和快速复用</p></div>
</div>
<div class="cta"><h2>准备好开始了吗？</h2><p>加入数千开发者的行列，用AI加速你的开发</p><a href="#" class="btn">免费体验</a></div>
</body></html>`
}

function generateForm() {
  return `<!DOCTYPE html>
<html lang="zh"><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Contact Form</title><style>
*{margin:0;padding:0;box-sizing:border-box}
body{font-family:system-ui,sans-serif;background:linear-gradient(135deg,#667eea,#764ba2);min-height:100vh;display:flex;align-items:center;justify-content:center;padding:20px}
.form{background:#fff;border-radius:20px;padding:40px;width:480px;max-width:90vw;box-shadow:0 20px 60px rgba(0,0,0,.15)}
.form h1{font-size:28px;margin-bottom:8px}.form p{color:#64748b;margin-bottom:32px}
.field{margin-bottom:20px}
.field label{display:block;font-size:14px;font-weight:600;margin-bottom:6px;color:#1e293b}
.field input,.field textarea{width:100%;padding:12px 16px;border:2px solid #e2e8f0;border-radius:10px;font-size:14px;transition:border-color .2s;font-family:inherit}
.field input:focus,.field textarea:focus{outline:none;border-color:#6366f1}
.field .err{color:#ef4444;font-size:12px;margin-top:4px;display:none}
.field.invalid input,.field.invalid textarea{border-color:#ef4444}
.field.invalid .err{display:block}
button{width:100%;padding:14px;background:linear-gradient(135deg,#6366f1,#8b5cf6);color:#fff;border:none;border-radius:10px;font-size:16px;font-weight:600;cursor:pointer;transition:transform .2s}
button:hover{transform:translateY(-1px)}
.success{text-align:center;padding:20px;background:#22c55e15;border-radius:12px;color:#22c55e;display:none}
.success.show{display:block}
</style></head><body>
<div class="form"><h1>📬 联系我们</h1><p>填写表单，我们会尽快回复您</p>
<form id="contactForm" onsubmit="return submitForm(event)">
<div class="field"><label>姓名</label><input id="name" placeholder="请输入姓名"><div class="err">请输入姓名</div></div>
<div class="field"><label>邮箱</label><input id="email" type="email" placeholder="请输入邮箱"><div class="err">请输入有效邮箱</div></div>
<div class="field"><label>留言</label><textarea id="msg" rows="4" placeholder="请输入留言内容"></textarea><div class="err">请输入留言内容</div></div>
<button type="submit">发送消息</button></form>
<div class="success" id="success">✓ 发送成功！我们会尽快回复您。</div>
</div>
<script>
function submitForm(e){e.preventDefault();let valid=true
const fields=['name','email','msg']
fields.forEach(f=>{const el=document.getElementById(f),field=el.parentElement
if(!el.value.trim()||(f==='email'&&!/^[^@]+@[^@]+.[^@]+$/.test(el.value))){field.classList.add('invalid');valid=false}else{field.classList.remove('invalid')}})
if(valid){document.getElementById('contactForm').style.display='none';document.getElementById('success').classList.add('show')}
return false}
</script></body></html>`
}

function generateTimer() {
  return `<!DOCTYPE html>
<html lang="zh"><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Pomodoro Timer</title><style>
*{margin:0;padding:0;box-sizing:border-box}
body{font-family:system-ui,sans-serif;background:#1a1a2e;color:#fff;min-height:100vh;display:flex;align-items:center;justify-content:center}
.app{text-align:center}
.time{font-size:96px;font-weight:700;font-variant-numeric:tabular-nums;margin:32px 0;background:linear-gradient(135deg,#6366f1,#8b5cf6);-webkit-background-clip:text;-webkit-text-fill-color:transparent}
.mode{font-size:20px;color:#94a3b8;margin-bottom:8px}
.btns{display:flex;gap:16px;justify-content:center}
button{padding:12px 32px;border:none;border-radius:12px;font-size:16px;cursor:pointer;transition:all .2s;font-family:inherit}
.btn-primary{background:linear-gradient(135deg,#6366f1,#8b5cf6);color:#fff}
.btn-secondary{background:#2a2a4e;color:#94a3b8}
button:hover{transform:scale(1.05)}
.modes{display:flex;gap:8px;justify-content:center;margin-bottom:24px}
.mode-btn{padding:8px 20px;border:none;border-radius:20px;background:#2a2a4e;color:#94a3b8;cursor:pointer;font-size:14px}
.mode-btn.active{background:#6366f1;color:#fff}
</style></head><body>
<div class="app"><h1>🍅 番茄钟</h1>
<div class="modes">
<button class="mode-btn active" onclick="setMode(25,'专注')">专注</button>
<button class="mode-btn" onclick="setMode(5,'短休息')">短休息</button>
<button class="mode-btn" onclick="setMode(15,'长休息')">长休息</button>
</div>
<div class="mode" id="modeLabel">专注</div>
<div class="time" id="time">25:00</div>
<div class="btns">
<button class="btn-primary" id="startBtn" onclick="toggle()">开始</button>
<button class="btn-secondary" onclick="reset()">重置</button>
</div></div>
<script>
let duration=25,remaining=25*60,running=false,timer=null,mode='专注'
const timeEl=document.getElementById('time'),modeEl=document.getElementById('modeLabel'),btn=document.getElementById('startBtn')
function fmt(s){return String(Math.floor(s/60)).padStart(2,'0')+':'+String(s%60).padStart(2,'0')}
function update(){timeEl.textContent=fmt(remaining)}
function toggle(){if(running){clearInterval(timer);running=false;btn.textContent='开始'}else{running=true;btn.textContent='暂停';timer=setInterval(()=>{remaining--;update();if(remaining<=0){clearInterval(timer);running=false;btn.textContent='开始';alert(mode+'完成！')}},1000)}}
function reset(){clearInterval(timer);running=false;remaining=duration*60;btn.textContent='开始';update()}
function setMode(min,label){duration=min;remaining=min*60;mode=label;modeEl.textContent=label;reset();document.querySelectorAll('.mode-btn').forEach(b=>b.classList.remove('active'));event.target.classList.add('active')}
update()
</script></body></html>`
}

function generateGenericApp(prompt) {
  return `<!DOCTYPE html>
<html lang="zh"><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Generated App</title><style>
*{margin:0;padding:0;box-sizing:border-box}
body{font-family:system-ui,sans-serif;background:linear-gradient(135deg,#667eea,#764ba2);min-height:100vh;display:flex;align-items:center;justify-content:center;padding:20px}
.card{background:#fff;border-radius:20px;padding:48px;max-width:500px;text-align:center;box-shadow:0 20px 60px rgba(0,0,0,.15)}
.card h1{font-size:28px;margin-bottom:12px;background:linear-gradient(135deg,#6366f1,#8b5cf6);-webkit-background-clip:text;-webkit-text-fill-color:transparent}
.card p{color:#64748b;font-size:16px;line-height:1.6;margin-bottom:24px}
.card .prompt{background:#f0f0f5;border-radius:12px;padding:16px;font-size:14px;color:#475569;margin-bottom:24px}
.btn{display:inline-block;padding:12px 32px;background:linear-gradient(135deg,#6366f1,#8b5cf6);color:#fff;border-radius:10px;text-decoration:none;font-size:16px;font-weight:600}
</style></head><body>
<div class="card"><h1>✨ AI 生成应用</h1><p>这是根据您的描述生成的应用预览</p>
<div class="prompt">需求：${prompt}</div>
<a href="#" class="btn">开始使用</a></div>
</body></html>`
}
