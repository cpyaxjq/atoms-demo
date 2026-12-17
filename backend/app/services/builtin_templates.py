"""Built-in template generators for offline/fallback mode."""
import html as _html


def _wrap(title, body_html, styles, scripts):
    """Wrap components into a complete HTML page."""
    return f"""<!DOCTYPE html>
<html lang="zh-CN">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1.0">
<title>{_html.escape(title)}</title>
<style>
*{{margin:0;padding:0;box-sizing:border-box}}
{styles}
</style>
</head>
<body>
{body_html}
<script>
{scripts}
</script>
</body>
</html>"""


def calculator():
    body = """<div class="calc">
  <div class="display"><div class="expr" id="expr"></div><div id="res">0</div></div>
  <div class="btns">
    <button class="c" onclick="clr()">AC</button><button class="f" onclick="sign()">\u00b1</button><button class="f" onclick="pct()">%</button><button class="o" onclick="setOp('/')">\u00f7</button>
    <button class="n" onclick="num('7')">7</button><button class="n" onclick="num('8')">8</button><button class="n" onclick="num('9')">9</button><button class="o" onclick="setOp('*')">\u00d7</button>
    <button class="n" onclick="num('4')">4</button><button class="n" onclick="num('5')">5</button><button class="n" onclick="num('6')">6</button><button class="o" onclick="setOp('-')">\u2212</button>
    <button class="n" onclick="num('1')">1</button><button class="n" onclick="num('2')">2</button><button class="n" onclick="num('3')">3</button><button class="o" onclick="setOp('+')">+</button>
    <button class="n" onclick="num('0')" style="grid-column:span 2">0</button><button class="n" onclick="dot()">.</button><button class="e" onclick="eq()">=</button>
  </div>
</div>"""
    css = """body{display:flex;justify-content:center;align-items:center;min-height:100vh;background:linear-gradient(135deg,#667eea,#764ba2);font-family:sans-serif}
.calc{background:#1a1a2e;border-radius:20px;padding:24px;box-shadow:0 20px 60px rgba(0,0,0,.5);width:340px}
.display{background:#0f0f1e;color:#fff;border-radius:12px;padding:20px;text-align:right;font-size:2.5rem;margin-bottom:16px;min-height:80px;display:flex;flex-direction:column;justify-content:flex-end;word-break:break-all}
.expr{font-size:1rem;color:#888;margin-bottom:4px;min-height:20px}
.btns{display:grid;grid-template-columns:repeat(4,1fr);gap:12px}
button{border:none;border-radius:12px;padding:20px;font-size:1.3rem;cursor:pointer;transition:all .2s;font-weight:600}
button:active{transform:scale(.95)}
.n{background:#2a2a4e;color:#fff}.o{background:#ff9500;color:#fff}.f{background:#a5a5a5;color:#000}.e{background:#34c759;color:#fff}.c{background:#ff3b30;color:#fff}
button:hover{opacity:.85}"""
    js = """let cur="0",prev=null,oper=null,ex="";
const R=document.getElementById("res"),E=document.getElementById("expr");
const sym={"+":"+","-":"\u2212","*":"\u00d7","/":"\u00f7"};
const upd=()=>{R.textContent=cur;E.textContent=ex};
function num(n){cur=cur==="0"?n:cur+n;upd()}
function dot(){if(!cur.includes("."))cur+=".";upd()}
function setOp(o){if(oper&&prev!==null)eq();prev=parseFloat(cur);oper=o;ex=cur+" "+sym[o];cur="0";upd()}
function eq(){if(!oper||prev===null)return;const n=parseFloat(cur);let r;switch(oper){case"+":r=prev+n;break;case"-":r=prev-n;break;case"*":r=prev*n;break;case"/":r=n===0?"Error":prev/n}ex=prev+" "+sym[oper]+" "+n+" =";cur=String(r);prev=null;oper=null;upd()}
function clr(){cur="0";prev=null;oper=null;ex="";upd()}
function sign(){cur=String(-parseFloat(cur));upd()}
function pct(){cur=String(parseFloat(cur)/100);upd()}"""
    return _wrap("计算器", body, css, js)


def todo_list():
    body = """<div class="app">
<h1>\U0001f4cb 我的待办</h1>
<div class="bar"><input type="text" id="inp" placeholder="添加新任务..." onkeypress="if(event.key==='Enter')add()"><button onclick="add()">添加</button></div>
<div class="stats">
<div class="stat"><div class="num" id="tc">0</div><div class="lbl">总计</div></div>
<div class="stat"><div class="num" id="dc">0</div><div class="lbl">已完成</div></div>
<div class="stat"><div class="num" id="lc">0</div><div class="lbl">待完成</div></div>
</div>
<div class="filter">
<button class="active" onclick="sf('all',this)">全部</button><button onclick="sf('active',this)">未完成</button><button onclick="sf('done',this)">已完成</button>
</div>
<ul id="list"></ul>
</div>"""
    css = """body{font-family:sans-serif;background:#f0f2f5;min-height:100vh;display:flex;justify-content:center;padding:40px 20px}
.app{width:100%;max-width:560px}h1{text-align:center;color:#1a73e8;margin-bottom:24px;font-size:2rem}
.bar{display:flex;gap:12px;margin-bottom:24px}.bar input{flex:1;padding:14px 18px;border:2px solid #e0e0e0;border-radius:12px;font-size:1rem;outline:none;transition:border-color .3s}.bar input:focus{border-color:#1a73e8}.bar button{padding:14px 28px;background:#1a73e8;color:#fff;border:none;border-radius:12px;font-size:1rem;cursor:pointer;font-weight:600;transition:all .2s}.bar button:hover{background:#1557b0;transform:translateY(-2px)}
.stats{display:flex;gap:12px;margin-bottom:16px}.stat{flex:1;background:#fff;border-radius:12px;padding:16px;text-align:center;box-shadow:0 2px 8px rgba(0,0,0,.06)}.stat .num{font-size:1.8rem;font-weight:700}.stat .lbl{color:#888;font-size:.85rem;margin-top:4px}
ul{list-style:none}.item{display:flex;align-items:center;gap:12px;background:#fff;border-radius:12px;padding:16px;margin-bottom:10px;box-shadow:0 2px 8px rgba(0,0,0,.06);transition:all .3s}.item.done{opacity:.6}.item.done .text{text-decoration:line-through;color:#999}.check{width:24px;height:24px;border:2px solid #1a73e8;border-radius:50%;cursor:pointer;display:flex;align-items:center;justify-content:center;flex-shrink:0;transition:all .2s}.item.done .check{background:#1a73e8;color:#fff}.text{flex:1;font-size:1rem;color:#333}.del{color:#ff5252;cursor:pointer;font-size:1.2rem;opacity:0;transition:opacity .2s}.item:hover .del{opacity:1}.empty{text-align:center;color:#bbb;padding:40px;font-size:1.1rem}
.filter{display:flex;gap:8px;margin-bottom:16px}.filter button{padding:8px 20px;border:none;border-radius:8px;cursor:pointer;background:#fff;color:#666;font-size:.9rem;transition:all .2s}.filter button.active{background:#1a73e8;color:#fff}"""
    js = """let todos=JSON.parse(localStorage.getItem("todos")||"[]"),f="all";
const L=document.getElementById("list");const save=()=>localStorage.setItem("todos",JSON.stringify(todos));
function add(){const i=document.getElementById("inp");if(!i.value.trim())return;todos.push({id:Date.now(),text:i.value.trim(),done:false});i.value="";save();render()}
function toggle(id){todos=todos.map(t=>t.id===id?{...t,done:!t.done}:t);save();render()}
function del(id){todos=todos.filter(t=>t.id!==id);save();render()}
function sf(v,b){f=v;document.querySelectorAll(".filter button").forEach(x=>x.classList.remove("active"));b.classList.add("active");render()}
function render(){const fl=todos.filter(t=>f==="all"||(f==="done"&&t.done)||(f==="active"&&!t.done));L.innerHTML=fl.length?fl.map(t=>'<li class="item '+(t.done?'done':'')+'"><div class="check" onclick="toggle('+t.id+')">'+(t.done?'\u2713':'')+'</div><span class="text">'+t.text+'</span><span class="del" onclick="del('+t.id+')">\u2715</span></li>').join(""):'<div class="empty">暂无任务</div>';document.getElementById("tc").textContent=todos.length;document.getElementById("dc").textContent=todos.filter(t=>t.done).length;document.getElementById("lc").textContent=todos.filter(t=>!t.done).length}
render()"""
    return _wrap("待办清单", body, css, js)


def snake_game():
    body = """<h1>\U0001f40d 贪吃蛇</h1>
<div class="score" id="score">得分: 0</div>
<canvas id="c" width="400" height="400"></canvas>
<button id="btn" onclick="start()">开始游戏</button>
<div class="info">使用方向键或 WASD 控制方向</div>"""
    css = """body{display:flex;flex-direction:column;align-items:center;justify-content:center;min-height:100vh;background:#1a1a2e;font-family:sans-serif;color:#fff}h1{margin-bottom:10px;font-size:1.8rem}.score{font-size:1.3rem;margin-bottom:15px;color:#4ade80}canvas{border:3px solid #4ade80;border-radius:8px;box-shadow:0 0 30px rgba(74,222,128,.3)}.info{margin-top:15px;color:#888;font-size:.9rem}button{margin-top:15px;padding:12px 32px;background:#4ade80;color:#1a1a2e;border:none;border-radius:8px;font-size:1rem;cursor:pointer;font-weight:700;transition:all .2s}button:hover{transform:translateY(-2px);box-shadow:0 5px 15px rgba(74,222,128,.4)}"""
    js = """const c=document.getElementById("c"),ctx=c.getContext("2d"),G=20,S=20;let snake,food,dir,score,running,gl;
function start(){snake=[{x:10,y:10}];dir={x:0,y:0};score=0;running=true;document.getElementById("score").textContent="得分: 0";document.getElementById("btn").textContent="重新开始";pf();clearInterval(gl);gl=setInterval(tick,120)}
function pf(){food={x:Math.floor(Math.random()*G),y:Math.floor(Math.random()*G)}}
function tick(){if(!running)return;const h={x:snake[0].x+dir.x,y:snake[0].y+dir.y};if(h.x<0||h.x>=G||h.y<0||h.y>=G||snake.some(s=>s.x===h.x&&s.y===h.y)){running=false;ctx.fillStyle="rgba(0,0,0,.7)";ctx.fillRect(0,0,400,400);ctx.fillStyle="#ff5252";ctx.font="30px sans-serif";ctx.textAlign="center";ctx.fillText("游戏结束!",200,200);ctx.font="16px sans-serif";ctx.fillText("得分: "+score,200,230);return}snake.unshift(h);if(h.x===food.x&&h.y===food.y){score++;document.getElementById("score").textContent="得分: "+score;pf()}else snake.pop();draw()}
function draw(){ctx.fillStyle="#1a1a2e";ctx.fillRect(0,0,400,400);ctx.fillStyle="#4ade80";snake.forEach(s=>ctx.fillRect(s.x*S,s.y*S,S-1,S-1));ctx.fillStyle="#ff5252";ctx.beginPath();ctx.arc(food.x*S+S/2,food.y*S+S/2,S/2-1,0,Math.PI*2);ctx.fill()}
document.addEventListener("keydown",e=>{const k=e.key.toLowerCase();if((k==="arrowup"||k==="w")&&dir.y===0)dir={x:0,y:-1};else if((k==="arrowdown"||k==="s")&&dir.y===0)dir={x:0,y:1};else if((k==="arrowleft"||k==="a")&&dir.x===0)dir={x:-1,y:0};else if((k==="arrowright"||k==="d")&&dir.x===0)dir={x:1,y:0}})"""
    return _wrap("贪吃蛇", body, css, js)


def clock():
    body = """<div class="clock" id="clock">00:00:00</div>
<div class="date" id="date"></div>
<div class="greet" id="greet"></div>"""
    css = """body{display:flex;flex-direction:column;align-items:center;justify-content:center;min-height:100vh;background:linear-gradient(135deg,#0f0c29,#302b63,#24243e);font-family:sans-serif;color:#fff}.clock{font-size:5rem;font-weight:300;letter-spacing:4px;text-shadow:0 0 30px rgba(102,126,234,.5)}.date{font-size:1.5rem;color:#a0a0c0;margin-top:16px}.greet{font-size:1.2rem;color:#667eea;margin-top:8px}"""
    js = """function upd(){const n=new Date();const h=String(n.getHours()).padStart(2,"0"),m=String(n.getMinutes()).padStart(2,"0"),s=String(n.getSeconds()).padStart(2,"0");document.getElementById("clock").textContent=h+":"+m+":"+s;const d=["星期日","星期一","星期二","星期三","星期四","星期五","星期六"];document.getElementById("date").textContent=n.getFullYear()+"年"+(n.getMonth()+1)+"月"+n.getDate()+"日 "+d[n.getDay()];const hr=n.getHours();let g;if(hr<6)g="夜深了，注意休息";else if(hr<12)g="早上好！";else if(hr<14)g="中午好！";else if(hr<18)g="下午好！";else if(hr<22)g="晚上好！";else g="夜深了";document.getElementById("greet").textContent=g}upd();setInterval(upd,1000)"""
    return _wrap("数字时钟", body, css, js)


def paint():
    body = """<h1>\U0001f3a8 画板</h1>
<div class="tools"><input type="color" id="color" value="#667eea"><input type="range" id="size" min="1" max="30" value="4"><span id="sz">4</span>px<button id="clear" onclick="clearCanvas()">清空</button><button id="save" onclick="saveCanvas()">保存</button></div>
<canvas id="c" width="600" height="400"></canvas>"""
    css = """body{font-family:sans-serif;background:#f0f2f5;min-height:100vh;display:flex;flex-direction:column;align-items:center;padding:20px}h1{color:#333;margin-bottom:16px}.tools{display:flex;gap:10px;margin-bottom:16px;align-items:center;flex-wrap:wrap;justify-content:center}.tools input[type=color]{width:50px;height:40px;border:none;border-radius:8px;cursor:pointer}.tools input[type=range]{width:120px}#sz{color:#666;font-size:.9rem}.tools button{padding:10px 20px;border:none;border-radius:8px;cursor:pointer;font-size:.9rem;font-weight:600;transition:all .2s}.tools button:hover{opacity:.85}#clear{background:#ff5252;color:#fff}#save{background:#4caf50;color:#fff}canvas{background:#fff;border-radius:12px;box-shadow:0 4px 20px rgba(0,0,0,.1);cursor:crosshair}"""
    js = """const c=document.getElementById("c"),ctx=c.getContext("2d");let drawing=false,lx=0,ly=0;const sz=document.getElementById("size"),col=document.getElementById("color");sz.oninput=()=>document.getElementById("sz").textContent=sz.value;function pos(e){const r=c.getBoundingClientRect();return{x:e.clientX-r.left,y:e.clientY-r.top}}c.addEventListener("mousedown",e=>{drawing=true;const p=pos(e);lx=p.x;ly=p.y});c.addEventListener("mousemove",e=>{if(!drawing)return;const p=pos(e);ctx.strokeStyle=col.value;ctx.lineWidth=sz.value;ctx.lineCap="round";ctx.beginPath();ctx.moveTo(lx,ly);ctx.lineTo(p.x,p.y);ctx.stroke();lx=p.x;ly=p.y});c.addEventListener("mouseup",()=>drawing=false);c.addEventListener("mouseleave",()=>drawing=false);function clearCanvas(){ctx.fillStyle="#fff";ctx.fillRect(0,0,600,400)}function saveCanvas(){const a=document.createElement("a");a.download="painting.png";a.href=c.toDataURL();a.click()}clearCanvas()"""
    return _wrap("画板", body, css, js)


def notes():
    body = """<div class="app"><div class="sidebar"><h2>\U0001f4dd 笔记列表</h2><button class="new" onclick="newNote()">+ 新建</button><ul id="noteList"></ul></div><div class="main"><input type="text" id="title" placeholder="标题..." oninput="saveCurrent()"><textarea id="content" placeholder="开始输入..." oninput="saveCurrent()"></textarea></div></div>"""
    css = """body{font-family:sans-serif;background:#f5f5f5;margin:0;height:100vh;overflow:hidden}.app{display:flex;height:100vh}.sidebar{width:280px;background:#2c3e50;color:#fff;padding:20px;overflow-y:auto;flex-shrink:0}.sidebar h2{margin-bottom:16px;font-size:1.3rem}.sidebar .new{width:100%;padding:10px;background:#3498db;color:#fff;border:none;border-radius:8px;cursor:pointer;font-size:1rem;margin-bottom:12px;transition:all .2s}.sidebar .new:hover{background:#2980b9}.sidebar ul{list-style:none;padding:0}.sidebar li{padding:12px;border-radius:8px;cursor:pointer;margin-bottom:6px;transition:all .2s;display:flex;justify-content:space-between;align-items:center}.sidebar li:hover{background:rgba(255,255,255,.1)}.sidebar li.active{background:#3498db}.sidebar li .del{color:#e74c3c;opacity:0;transition:opacity .2s}.sidebar li:hover .del{opacity:1}.main{flex:1;display:flex;flex-direction:column;padding:24px;background:#fff}.main input{border:none;font-size:1.5rem;font-weight:700;outline:none;margin-bottom:16px;padding:8px 0;border-bottom:2px solid #eee}.main textarea{flex:1;border:none;font-size:1rem;outline:none;resize:none;padding:8px;font-family:inherit;line-height:1.6}"""
    js = """let notes=JSON.parse(localStorage.getItem("notes")||"[]"),curId=null;const NL=document.getElementById("noteList"),TI=document.getElementById("title"),CO=document.getElementById("content");function save(){localStorage.setItem("notes",JSON.stringify(notes))}function newNote(){const n={id:Date.now(),title:"新笔记",content:""};notes.unshift(n);curId=n.id;TI.value=n.title;CO.value=n.content;save();render()}function selectNote(id){const n=notes.find(x=>x.id===id);if(!n)return;curId=id;TI.value=n.title;CO.value=n.content;render()}function saveCurrent(){if(curId===null)return;const n=notes.find(x=>x.id===curId);if(!n)return;n.title=TI.value;n.content=CO.value;save();render()}function delNote(id,e){e.stopPropagation();notes=notes.filter(x=>x.id!==id);if(curId===id)curId=null;save();render();if(notes.length>0)selectNote(notes[0].id)}function render(){NL.innerHTML=notes.length?notes.map(n=>'<li class="'+(n.id===curId?'active':'')+'" onclick="selectNote('+n.id+')"><span>'+(n.title||'无标题')+'</span><span class="del" onclick="delNote('+n.id+',event)">\u2715</span></li>').join(""):'<li style=color:#888>暂无笔记</li>'}if(notes.length===0)newNote();else selectNote(notes[0].id)"""
    return _wrap("记事本", body, css, js)


def quiz():
    body = """<div class="app"><div id="startScreen"><h1>\U0001f9e0 知识问答</h1><p class="desc">挑战你的知识储备！</p><button class="start-btn" onclick="startQuiz()">开始答题</button></div><div id="quizScreen" style="display:none"><div class="progress"><div class="bar" id="progressBar"></div></div><div class="q-info">第 <span id="qNum">1</span> / <span id="qTotal">5</span> 题</div><div class="question" id="question"></div><div class="options" id="options"></div></div><div id="resultScreen" style="display:none"><h1>\U0001f3c6 答题完成</h1><div class="score" id="finalScore"></div><button class="start-btn" onclick="startQuiz()">再来一次</button></div></div>"""
    css = """body{font-family:sans-serif;background:linear-gradient(135deg,#667eea,#764ba2);min-height:100vh;display:flex;align-items:center;justify-content:center;padding:20px}.app{background:#fff;border-radius:20px;padding:48px;max-width:500px;width:100%;box-shadow:0 20px 60px rgba(0,0,0,.2);text-align:center}h1{font-size:2rem;margin-bottom:20px;color:#333}.desc{color:#888;font-size:1.1rem;margin-bottom:30px}.start-btn{padding:16px 48px;background:#667eea;color:#fff;border:none;border-radius:12px;font-size:1.2rem;cursor:pointer;transition:all .2s;font-weight:600}.start-btn:hover{transform:translateY(-2px);box-shadow:0 5px 20px rgba(102,126,234,.4)}.progress{width:100%;height:6px;background:#eee;border-radius:3px;margin-bottom:20px;overflow:hidden}.bar{height:100%;background:#667eea;border-radius:3px;transition:width .3s}.q-info{color:#888;margin-bottom:16px}.question{font-size:1.3rem;font-weight:600;margin-bottom:24px;color:#333}.options{display:flex;flex-direction:column;gap:12px}.opt{padding:16px;background:#f5f5f5;border:2px solid transparent;border-radius:12px;cursor:pointer;font-size:1rem;transition:all .2s;text-align:left}.opt:hover{border-color:#667eea}.opt.correct{background:#d4edda;border-color:#28a745}.opt.wrong{background:#f8d7da;border-color:#dc3545}.score{font-size:3rem;font-weight:700;color:#667eea;margin:20px 0}"""
    js = """const Q=[{q:"HTML中表示段落的标签是？",o:["<p>","<para>","<paragraph>","<text>"],a:0},{q:"CSS中设置文字颜色的属性是？",o:["text-color","font-color","color","text-style"],a:2},{q:"JavaScript中声明常量使用？",o:["var","let","const","final"],a:2},{q:"哪个不是HTTP方法？",o:["GET","POST","SEND","DELETE"],a:2},{q:"CSS Flexbox中水平居中用？",o:["align-items:center","justify-content:center","text-align:center","margin:auto"],a:1}];let qi=0,score=0;function startQuiz(){qi=0;score=0;document.getElementById("startScreen").style.display="none";document.getElementById("resultScreen").style.display="none";document.getElementById("quizScreen").style.display="block";document.getElementById("qTotal").textContent=Q.length;showQ()}function showQ(){const q=Q[qi];document.getElementById("qNum").textContent=qi+1;document.getElementById("progressBar").style.width=((qi)/Q.length*100)+"%";document.getElementById("question").textContent=q.q;const o=document.getElementById("options");o.innerHTML=q.o.map((opt,i)=>'<div class="opt" onclick="answer('+i+')">'+opt+'</div>').join("")}function answer(i){const q=Q[qi];const opts=document.querySelectorAll(".opt");opts.forEach(o=>o.style.pointerEvents="none");if(i===q.a){opts[i].classList.add("correct");score++}else{opts[i].classList.add("wrong");opts[q.a].classList.add("correct")}setTimeout(()=>{qi++;if(qi<Q.length)showQ();else{document.getElementById("quizScreen").style.display="none";document.getElementById("resultScreen").style.display="block";document.getElementById("finalScore").textContent=score+" / "+Q.length}},1000)}"""
    return _wrap("知识问答", body, css, js)


def pomodoro():
    body = """<div class="app"><h1>\U0001f345 番茄钟</h1><div class="timer" id="timer">25:00</div><div class="mode" id="mode">专注模式</div><div class="controls"><button id="startBtn" onclick="toggle()">开始</button><button onclick="reset()">重置</button></div><div class="stats"><div class="stat"><span class="num" id="sessions">0</span><span class="lbl">完成番茄</span></div><div class="stat"><span class="num" id="totalTime">0</span><span class="lbl">专注分钟</span></div></div></div>"""
    css = """body{font-family:sans-serif;background:linear-gradient(135deg,#e74c3c,#c0392b);min-height:100vh;display:flex;align-items:center;justify-content:center;padding:20px}.app{background:#fff;border-radius:24px;padding:48px;text-align:center;box-shadow:0 20px 60px rgba(0,0,0,.2);max-width:400px;width:100%}h1{font-size:2rem;margin-bottom:20px;color:#333}.timer{font-size:4rem;font-weight:700;color:#e74c3c;margin-bottom:8px}.mode{color:#888;font-size:1.1rem;margin-bottom:24px}.controls{display:flex;gap:12px;justify-content:center;margin-bottom:30px}.controls button{padding:12px 36px;border:none;border-radius:12px;font-size:1rem;cursor:pointer;font-weight:600;transition:all .2s}#startBtn{background:#e74c3c;color:#fff}.controls button:nth-child(2){background:#f0f0f0;color:#666}.controls button:hover{transform:translateY(-2px)}.stats{display:flex;gap:20px;justify-content:center}.stat{display:flex;flex-direction:column;gap:4px}.stat .num{font-size:1.8rem;font-weight:700;color:#e74c3c}.stat .lbl{color:#888;font-size:.85rem}"""
    js = """let work=25,brk=5,time=work*60,running=false,mode="work",sessions=0,totalMin=0,interval;const T=document.getElementById("timer"),M=document.getElementById("mode"),B=document.getElementById("startBtn");function fmt(s){return String(Math.floor(s/60)).padStart(2,"0")+":"+String(s%60).padStart(2,"0")}function toggle(){if(running){clearInterval(interval);running=false;B.textContent="开始"}else{running=true;B.textContent="暂停";interval=setInterval(()=>{time--;if(time<=0){if(mode==="work"){sessions++;totalMin+=work;document.getElementById("sessions").textContent=sessions;document.getElementById("totalTime").textContent=totalMin;mode="break";time=brk*60;M.textContent="休息模式"}else{mode="work";time=work*60;M.textContent="专注模式"}}T.textContent=fmt(time)},1000)}}function reset(){clearInterval(interval);running=false;mode="work";time=work*60;T.textContent=fmt(time);M.textContent="专注模式";B.textContent="开始"}"""
    return _wrap("番茄钟", body, css, js)


def color_picker():
    body = """<div class="app"><h1>\U0001f3a8 颜色选择器</h1><div class="picker-area"><input type="color" id="picker" value="#667eea"><div class="preview" id="preview" style="background:#667eea"></div></div><div class="info"><div class="row"><label>HEX</label><input type="text" id="hex" value="#667eea" readonly></div><div class="row"><label>RGB</label><input type="text" id="rgb" readonly></div><div class="row"><label>HSL</label><input type="text" id="hsl" readonly></div></div><div class="palette" id="palette"></div></div>"""
    css = """body{font-family:sans-serif;background:#f0f2f5;min-height:100vh;display:flex;align-items:center;justify-content:center;padding:20px}.app{background:#fff;border-radius:20px;padding:40px;max-width:420px;width:100%;box-shadow:0 10px 40px rgba(0,0,0,.1)}h1{text-align:center;margin-bottom:24px;color:#333}.picker-area{display:flex;gap:16px;align-items:center;margin-bottom:24px}.picker-area input[type=color]{width:80px;height:80px;border:none;border-radius:12px;cursor:pointer}.preview{flex:1;height:80px;border-radius:12px;box-shadow:0 4px 12px rgba(0,0,0,.1)}.info{margin-bottom:24px}.row{display:flex;align-items:center;gap:12px;margin-bottom:10px}.row label{width:50px;color:#888;font-weight:600}.row input{flex:1;padding:10px 14px;border:2px solid #e0e0e0;border-radius:8px;font-size:.95rem;outline:none;font-family:monospace}.palette{display:grid;grid-template-columns:repeat(6,1fr);gap:8px}.palette div{height:40px;border-radius:8px;cursor:pointer;transition:transform .2s}.palette div:hover{transform:scale(1.1)}"""
    js = """const p=document.getElementById("picker"),pv=document.getElementById("preview"),hx=document.getElementById("hex"),rg=document.getElementById("rgb"),hs=document.getElementById("hsl"),pal=document.getElementById("palette");function hexToRgb(h){h=h.replace("#","");return{r:parseInt(h.substr(0,2),16),g:parseInt(h.substr(2,2),16),b:parseInt(h.substr(4,2),16)}}function rgbToHsl(r,g,b){r/=255;g/=255;b/=255;const mx=Math.max(r,g,b),mn=Math.min(r,g,b);let h,s,l=(mx+mn)/2;if(mx===mn){h=s=0}else{const d=mx-mn;s=l>0.5?d/(2-mx-mn):d/(mx+mn);switch(mx){case r:h=(g-b)/d+(g<b?6:0);break;case g:h=(b-r)/d+2;break;case b:h=(r-g)/d+4;break}h/=6}return{h:Math.round(h*360),s:Math.round(s*100),l:Math.round(l*100)}}function update(){const h=p.value;pv.style.background=h;hx.value=h;const c=hexToRgb(h);rg.value=c.r+", "+c.g+", "+c.b;const cl=rgbToHsl(c.r,c.g,c.b);hs.value=cl.h+"\u00b0, "+cl.s+"%, "+cl.l+"%"}p.oninput=update;const colors=["#ff6b6b","#feca57","#48dbfb","#1dd1a1","#5f27cd","#ff9ff3","#00d2d3","#54a0ff","#576574","#222f3e","#e74c3c","#3498db"];pal.innerHTML=colors.map(c=>'<div style="background:'+c+'" onclick="document.getElementById(\'picker\').value=\''+c+'\';update()"></div>').join("");update()"""
    return _wrap("颜色选择器", body, css, js)


def form_builder():
    body = """<div class="app"><h1>\U0001f4dd 用户反馈表单</h1><form id="form" onsubmit="return submitForm(event)"><div class="field"><label>姓名 *</label><input type="text" id="name" required placeholder="请输入姓名"></div><div class="field"><label>邮箱 *</label><input type="email" id="email" required placeholder="请输入邮箱"></div><div class="field"><label>年龄</label><input type="number" id="age" min="1" max="120" placeholder="请输入年龄"></div><div class="field"><label>性别</label><select id="gender"><option value="">请选择</option><option value="male">男</option><option value="female">女</option><option value="other">其他</option></select></div><div class="field"><label>满意度 *</label><div class="rating" id="rating"><span onclick="setRate(1)">\u2b50</span><span onclick="setRate(2)">\u2b50</span><span onclick="setRate(3)">\u2b50</span><span onclick="setRate(4)">\u2b50</span><span onclick="setRate(5)">\u2b50</span></div></div><div class="field"><label>反馈内容 *</label><textarea id="feedback" required rows="4" placeholder="请输入您的反馈..."></textarea></div><div class="field"><label><input type="checkbox" id="agree" required> 我同意隐私政策</label></div><button type="submit">提交反馈</button></form><div id="result" style="display:none"><h2>\u2705 提交成功</h2><p>感谢您的反馈！</p><button onclick="resetForm()">再次填写</button></div></div>"""
    css = """body{font-family:sans-serif;background:linear-gradient(135deg,#667eea,#764ba2);min-height:100vh;display:flex;align-items:center;justify-content:center;padding:20px}.app{background:#fff;border-radius:20px;padding:40px;max-width:500px;width:100%;box-shadow:0 20px 60px rgba(0,0,0,.2)}h1{text-align:center;margin-bottom:30px;color:#333}.field{margin-bottom:20px}.field label{display:block;margin-bottom:6px;color:#555;font-weight:600;font-size:.9rem}.field input,.field select,.field textarea{width:100%;padding:12px 16px;border:2px solid #e0e0e0;border-radius:10px;font-size:1rem;outline:none;transition:border-color .3s;box-sizing:border-box}.field input:focus,.field select:focus,.field textarea:focus{border-color:#667eea}.rating{font-size:1.5rem;cursor:pointer}.rating span{transition:all .2s}.rating span:hover{transform:scale(1.2)}button[type=submit]{width:100%;padding:14px;background:#667eea;color:#fff;border:none;border-radius:10px;font-size:1.1rem;cursor:pointer;font-weight:600;transition:all .2s}button[type=submit]:hover{background:#5568d3;transform:translateY(-2px)}#result{text-align:center}#result h2{color:#28a745;margin-bottom:12px}#result button{padding:10px 30px;background:#667eea;color:#fff;border:none;border-radius:8px;cursor:pointer;margin-top:16px}"""
    js = """let rate=0;function setRate(n){rate=n;const s=document.getElementById("rating").children;for(let i=0;i<5;i++)s[i].style.opacity=i<n?"1":"0.3"}function submitForm(e){e.preventDefault();document.getElementById("form").style.display="none";document.getElementById("result").style.display="block";return false}function resetForm(){document.getElementById("form").reset();document.getElementById("form").style.display="block";document.getElementById("result").style.display="none";rate=0;setRate(0)}setRate(0)"""
    return _wrap("用户反馈表单", body, css, js)


def weather_dashboard():
    body = """<div class="app"><h1>\U0001f324\ufe0f 天气面板</h1><div class="search"><input type="text" id="city" placeholder="输入城市名..." value="北京"><button onclick="searchWeather()">搜索</button></div><div class="weather-card" id="card"><div class="city" id="cityName">北京</div><div class="temp" id="temp">--\u00b0C</div><div class="desc" id="desc">--</div><div class="icon" id="icon">\U0001f30d</div><div class="details"><div class="detail"><span class="lbl">湿度</span><span class="val" id="humidity">--%</span></div><div class="detail"><span class="lbl">风速</span><span class="val" id="wind">--km/h</span></div><div class="detail"><span class="lbl">体感</span><span class="val" id="feels">--\u00b0C</span></div></div></div><div class="forecast" id="forecast"></div><div class="note">注：此为模拟数据演示</div></div>"""
    css = """body{font-family:sans-serif;background:linear-gradient(135deg,#89f7fe,#66a6ff);min-height:100vh;display:flex;align-items:center;justify-content:center;padding:20px}.app{background:rgba(255,255,255,.95);border-radius:24px;padding:36px;max-width:440px;width:100%;box-shadow:0 20px 60px rgba(0,0,0,.15)}h1{text-align:center;margin-bottom:20px;color:#333}.search{display:flex;gap:10px;margin-bottom:24px}.search input{flex:1;padding:12px 16px;border:2px solid #e0e0e0;border-radius:10px;font-size:1rem;outline:none}.search input:focus{border-color:#66a6ff}.search button{padding:12px 24px;background:#66a6ff;color:#fff;border:none;border-radius:10px;cursor:pointer;font-weight:600;transition:all .2s}.search button:hover{background:#5590ee}.weather-card{text-align:center;margin-bottom:24px}.city{font-size:1.5rem;color:#666;margin-bottom:8px}.temp{font-size:3.5rem;font-weight:700;color:#333}.desc{font-size:1.2rem;color:#888;margin-bottom:8px}.icon{font-size:3rem;margin-bottom:16px}.details{display:flex;justify-content:space-around}.detail{display:flex;flex-direction:column;gap:4px}.detail .lbl{color:#aaa;font-size:.85rem}.detail .val{font-size:1.1rem;font-weight:600;color:#555}.forecast{display:grid;grid-template-columns:repeat(5,1fr);gap:8px}.forecast .day{text-align:center;padding:12px 4px;background:#f5f7fa;border-radius:10px}.forecast .day .d{font-size:.8rem;color:#888}.forecast .day .i{font-size:1.5rem;margin:4px 0}.forecast .day .t{font-size:.9rem;font-weight:600;color:#555}.note{text-align:center;color:#bbb;font-size:.8rem;margin-top:16px}"""
    js = """const icons=["\u2600\ufe0f","\U0001f325\ufe0f","\u26c5","\U0001f327\ufe0f","\u26c8\ufe0f","\u2744\ufe0f"];const descs=["晴","多云","阴","小雨","雷雨","雪"];function genWeather(c){const t=Math.floor(Math.random()*30)+5;const h=Math.floor(Math.random()*40)+40;const w=Math.floor(Math.random()*20)+5;const idx=Math.floor(Math.random()*6);document.getElementById("cityName").textContent=c;document.getElementById("temp").textContent=t+"\u00b0C";document.getElementById("desc").textContent=descs[idx];document.getElementById("icon").textContent=icons[idx];document.getElementById("humidity").textContent=h+"%";document.getElementById("wind").textContent=w+"km/h";document.getElementById("feels").textContent=(t+Math.floor(Math.random()*4)-2)+"\u00b0C";let f="";for(let i=0;i<5;i++){const di=Math.floor(Math.random()*6);const ti=Math.floor(Math.random()*30)+5;const dn=["今天","明天","后天","周4","周5"][i];f+='<div class="day"><div class="d">'+dn+'</div><div class="i">'+icons[di]+'</div><div class="t">'+ti+'\u00b0</div></div>'}document.getElementById("forecast").innerHTML=f}function searchWeather(){const c=document.getElementById("city").value.trim()||"北京";genWeather(c)}genWeather("北京")"""
    return _wrap("天气面板", body, css, js)


# ---- Prompt matching ----

BUILTIN_TEMPLATES = [
    ("calculator", calculator, ["计算器", "calculator", "计算"]),
    ("todo_list", todo_list, ["待办", "todo", "任务清单", "todolist"]),
    ("snake_game", snake_game, ["贪吃蛇", "snake", "蛇"]),
    ("clock", clock, ["时钟", "clock", "时间", "实时时钟"]),
    ("paint", paint, ["画板", "paint", "画图", "绘画", "drawing"]),
    ("notes", notes, ["记事本", "notes", "笔记", "note", "备忘录"]),
    ("quiz", quiz, ["问答", "quiz", "测试", "题", "知识"]),
    ("pomodoro", pomodoro, ["番茄", "pomodoro", "计时器", "timer"]),
    ("color_picker", color_picker, ["颜色", "color", "色彩", "palette"]),
    ("form_builder", form_builder, ["表单", "form", "反馈", "问卷", "survey"]),
    ("weather_dashboard", weather_dashboard, ["天气", "weather", "气象"]),
]


def match_builtin(prompt):
    """Match a prompt to a built-in template. Returns HTML or empty string."""
    p = prompt.lower()
    for name, func, keywords in BUILTIN_TEMPLATES:
        for kw in keywords:
            if kw.lower() in p:
                return func()
    return ""


def default_page(prompt):
    """Generate a default landing page when no template matches and no LLM."""
    return _wrap(
        "生成应用",
        '<div class="app"><h1>\U0001f680 Atoms-Demo</h1><p class="subtitle">您描述的应用：</p><div class="prompt-box">'+prompt+'</p><p class="hint">内置模板引擎未匹配到对应应用。<br>请配置 LLM API 以获得完整AI生成能力，或尝试以下关键词：</p><div class="keywords"><span>计算器</span><span>待办清单</span><span>贪吃蛇</span><span>时钟</span><span>画板</span><span>记事本</span><span>问答</span><span>番茄钟</span><span>颜色选择器</span><span>表单</span><span>天气</span></div></div>',
        'body{font-family:sans-serif;background:linear-gradient(135deg,#667eea,#764ba2);min-height:100vh;display:flex;align-items:center;justify-content:center;padding:20px}.app{background:#fff;border-radius:24px;padding:48px;max-width:560px;width:100%;box-shadow:0 20px 60px rgba(0,0,0,.2);text-align:center}h1{font-size:2.2rem;color:#333;margin-bottom:16px}.subtitle{color:#888;font-size:1rem;margin-bottom:8px}.prompt-box{background:#f5f5f5;border-radius:12px;padding:16px;margin:12px 0 24px;color:#555;font-size:1.1rem}.hint{color:#999;font-size:.9rem;line-height:1.8;margin-bottom:20px}.keywords{display:flex;flex-wrap:wrap;gap:8px;justify-content:center}.keywords span{padding:6px 16px;background:#f0f4ff;color:#667eea;border-radius:20px;font-size:.85rem;cursor:pointer;transition:all .2s}.keywords span:hover{background:#667eea;color:#fff}',
        ''
    )
