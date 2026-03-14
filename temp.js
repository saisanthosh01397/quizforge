
'use strict';
const $=id=>document.getElementById(id);
let apiKey=localStorage.getItem('qf_key')||'';
let quizData=[],curQ=0,score=0,wrongCount=0,answered=false;
let timerInt=null,timerRemain=0,timerDur=0,quizStartTime=0,questionTimes=[];
let selectedOpts=[],quizFormat='single',chatHistory=[];
let drawing=false,eraserMode=false,lastX=0,lastY=0;
let totalPts=parseInt(localStorage.getItem('qf_pts')||'0');
let quizzesTaken=parseInt(localStorage.getItem('qf_qt')||'0');
let scores=JSON.parse(localStorage.getItem('qf_scores')||'[]');
let quizHistory=JSON.parse(localStorage.getItem('qf_history')||'[]');
let docText='',docFileName='';
let setupMode='topic'; // topic or doc
let geminiModel = localStorage.getItem('qf_model') || 'gemini-1.5-flash-latest';
let currentTheme = localStorage.getItem('qf_theme') || 'dark';

// ── INIT ──
window.addEventListener('DOMContentLoaded',()=>{
  if(!apiKey) $('apiModal').classList.remove('hidden');
  else { $('apiModal').classList.add('hidden'); fetchModels(); }
  setupNavTabs();
  setupApiModal();
  setupSettings();
  setupFormatGrid();
  setupGenerateBtn();
  setupResults();
  setupCollab();
  setupWhiteboard();
  setupAIChat();
  setupAccessibility();
  setupSharing();
  setupDocUpload();
  updateHomeStats();
  loadNotes();
  resumeQuiz();
  setupTheme();
});

// ── THEME ──
function setupTheme() {
  const btn = $('themeToggleBtn');
  if(!btn) return;
  if(currentTheme === 'light') {
    document.body.classList.add('light-mode');
    btn.textContent = '🌙';
  } else {
    document.body.classList.remove('light-mode');
    btn.textContent = '☀️';
  }
  btn.onclick = () => {
    if(document.body.classList.contains('light-mode')) {
      document.body.classList.remove('light-mode');
      currentTheme = 'dark';
      btn.textContent = '☀️';
    } else {
      document.body.classList.add('light-mode');
      currentTheme = 'light';
      btn.textContent = '🌙';
    }
    localStorage.setItem('qf_theme', currentTheme);
  };
}

// ── TOAST ──
function toast(msg,type='success'){
  const t=document.createElement('div');
  t.className=`toast-item ${type}`;t.textContent=msg;
  $('toast').appendChild(t);
  setTimeout(()=>t.remove(),3000);
}

// ── STAGE NAVIGATION ──
function goStage(id){
  document.querySelectorAll('.stage').forEach(s=>s.classList.remove('active'));
  document.querySelectorAll('.tb-tab').forEach(t=>{
    t.classList.toggle('active',t.dataset.stage===id);
  });
  const el=$(`s-${id}`);
  if(el) el.classList.add('active');
  if(id === 'collab') window.dispatchEvent(new Event('resize'));
  window.scrollTo&&el&&el.scrollTo(0,0);
}
function setupNavTabs(){
  document.querySelectorAll('.tb-tab').forEach(tab=>{
    tab.addEventListener('click',()=>goStage(tab.dataset.stage));
  });
}
// make goStage global
window.goStage=goStage;

// ── API MODAL ──
function setupApiModal(){
  $('saveApiBtn').onclick=()=>{
    const k=$('apiKeyInp').value.trim();
    if(k){
      apiKey=k;localStorage.setItem('qf_key',k);
      fetchModels();
    }
    $('apiModal').classList.add('hidden');
    toast('API key saved!');
  };
  $('skipApiBtn').onclick=()=>$('apiModal').classList.add('hidden');
}

// ── SETTINGS ──
function setupSettings(){
  $('settingsBtn').onclick=()=>{
    $('settingsApiInp').value=apiKey||'';
    $('settingsModelSel').value=geminiModel;
    fetchModels();
    $('settingsModal').classList.remove('hidden');
  };
  $('closeSettingsBtn').onclick=()=>$('settingsModal').classList.add('hidden');
  $('saveSettingsBtn').onclick=()=>{
    const k=$('settingsApiInp').value.trim();
    const m=$('settingsModelSel').value;
    geminiModel=m;
    localStorage.setItem('qf_model', m);
    if(k){
      apiKey=k;localStorage.setItem('qf_key',k);
      fetchModels();
    }
    toast('Settings saved!');
    $('settingsModal').classList.add('hidden');
  };
}

// ── GEMINI API ──
async function fetchModels() {
  if(!apiKey) return;
  try {
    const r=await fetch(`https://generativelanguage.googleapis.com/v1beta/models?key=${apiKey}`);
    if(r.ok){
      const d=await r.json();
      const sel=$('settingsModelSel');
      if(!sel) return;
      sel.innerHTML='';
      const validModels = d.models.filter(m=>m.supportedGenerationMethods.includes('generateContent') && !m.name.includes('vision'));
      validModels.forEach(m=>{
        const opt=document.createElement('option');
        const id=m.name.replace('models/','');
        opt.value=id;
        opt.textContent=`${m.displayName} (${id})`;
        if(id===geminiModel) opt.selected=true;
        sel.appendChild(opt);
      });
      if(sel.options.length>0 && !Array.from(sel.options).some(o=>o.value===geminiModel)){
        geminiModel=sel.options[0].value;
        localStorage.setItem('qf_model',geminiModel);
        sel.value=geminiModel;
      }
    }
  }catch(e){ console.error("Could not fetch models", e); }
}

async function callGemini(messages,systemInt){
  if(!apiKey){$('apiModal').classList.remove('hidden');throw new Error('No API key.');}
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${geminiModel}:generateContent?key=${apiKey}`;
  const payload = {
    contents: messages.map(m => ({ role: m.role, parts: [{text: m.content}] })),
    systemInstruction: { parts: [{text: systemInt}] },
    generationConfig: { temperature: 0.7 }
  };
  const r=await fetch(url,{
    method:'POST',
    headers:{'content-type':'application/json'},
    body:JSON.stringify(payload)
  });
  if(!r.ok){const e=await r.json();throw new Error(e.error?.message||'API error '+r.status);}
  const d=await r.json();
  if(!d.candidates || !d.candidates[0].content || !d.candidates[0].content.parts) throw new Error("Unexpected Gemini response structure.");
  return d.candidates[0].content.parts[0].text;
}

// ── SETUP UI TOGGLE ──
window.switchSetupMode = function(mode){
  setupMode = mode;
  $('tabTopic').classList.toggle('active', mode==='topic');
  $('tabDoc').classList.toggle('active', mode==='doc');
  $('modeTopic').style.display = mode==='topic' ? 'block' : 'none';
  $('modeDoc').style.display = mode==='doc' ? 'block' : 'none';
};

// ── FORMAT GRID ──
function setupFormatGrid(){
  quizFormat='single';
  document.querySelectorAll('.format-opt').forEach(el=>{
    el.addEventListener('click',()=>{
      document.querySelectorAll('.format-opt').forEach(e=>e.classList.remove('sel'));
      el.classList.add('sel');
      quizFormat=el.dataset.fmt;
    });
  });
  $('subjectSel').onchange=function(){$('customSubjectWrap').style.display=this.value==='custom'?'block':'none';};
}

// ── GENERATE QUIZ ──
function setupGenerateBtn(){$('generateBtn').onclick=generateQuiz;}
async function generateQuiz(){
  const diff=$('diffSel').value;
  const num=$('numQSel').value;
  const fmt=quizFormat;
  const fmtDesc=fmt==='single'?'single-answer MCQ only (type:"single")':fmt==='multi'?'multi-answer MCQ only (type:"multi")':fmt==='fill'?'fill-in-the-blank only (type:"fill")':'a balanced mix of single MCQ (type:"single"), multi MCQ (type:"multi"), and fill-in-the-blank (type:"fill")';
  
  let subj = 'Document Topic', chapter = 'Uploaded File', topic = 'Custom';
  let prompt = '';

  if(setupMode === 'doc'){
    if(!docText){ toast('Please upload a document first.', 'error'); return; }
    const docTopic = $('docTopicInp').value.trim();
    if(docTopic) topic = docTopic;
    prompt = `I have provided a document named "${docFileName}". 
    CONTEXT FROM DOCUMENT:
    """
    ${docText.slice(0, 30000)}
    """
    Generate ${num} quiz questions derived STRICTLY from the document above. 
    ${docTopic ? `FOCUS TOPIC: Focus specifically on "${docTopic}" within this document.` : ''}
    Difficulty: ${diff}.`;
  } else {
    subj=$('subjectSel').value==='custom'?($('customSubjectInp').value||'General'):$('subjectSel').value;
    chapter=$('chapterInp').value||'General';
    topic=$('topicInp').value||'General';
    prompt = `Generate ${num} quiz questions about ${subj} - ${chapter} - ${topic} at ${diff} difficulty.`;
  }
  
  prompt += ` Return ONLY a valid JSON array, no markdown or markdown codeblocks (no \`\`\`json). The response must be raw JSON. Each object: {"type":"single"|"multi"|"fill","question":"string","options":["A","B","C","D"],"correct":[0],"answer":"string","keywords":["word"],"explanation":"string"}. options and correct only for MCQ types. answer and keywords only for fill. Format: ${fmtDesc}.`;
  
  $('loadingOv').classList.remove('hidden');
  $('loadingText').textContent='Generating quiz with Google Gemini…';
  try{
    const raw=await callGemini([{role:'user',content:prompt}],'You are a professional quiz generator. Return only raw json array parseable by JSON.parse(). Do not wrap in markdown or backticks.');
    const cleaned=raw.replace(/```(json)?|```/g,'').trim();
    quizData=JSON.parse(cleaned);
    if(!Array.isArray(quizData)||!quizData.length)throw new Error('Invalid quiz format received.');
    $('loadingOv').classList.add('hidden');
    // store for sharing
    window._lastSubj=subj;window._lastChapter=chapter;window._lastTopic=topic;window._lastDiff=diff;
    const hostMode = $('hostModeCheck') && $('hostModeCheck').checked;
    if (hostMode) {
      localStorage.removeItem('qf_active_quiz');
      toast('Exam ready to host! Share this link with students.');
      openShareModal();
    } else {
      startQuiz(subj,chapter,topic,diff);
    }
  }catch(e){
    $('loadingOv').classList.add('hidden');
    toast('Error: '+e.message,'error');
  }
}

// ── QUIZ ENGINE ──
function startQuiz(subj,chapter,topic,diff){
  // Resume or new start
  if(!window._resumingQuiz){
    curQ=0;score=0;wrongCount=0;answered=false;
    questionTimes=[];quizStartTime=Date.now();selectedOpts=[];
  }
  
  $('qsTopic').textContent=`${subj} › ${chapter}`;
  $('qsMeta').textContent=`${quizData.length} questions · ${diff}`;
  buildQNavGrid();
  updateSidebarScore();
  goStage('quiz');
  
  saveActiveQuiz(subj, chapter, topic, diff); // Initial save
  
  if(!window._resumingQuiz){
    renderQuestion();
  } else {
    // Re-render current question without resetting answered state entirely if it was partially answered
    renderQuestion();
    window._resumingQuiz = false;
  }
}

function saveActiveQuiz(subj, chapter, topic, diff) {
  const activeQuiz = {
    quizData, curQ, score, wrongCount, questionTimes, selectedOpts, answered,
    meta: { subj, chapter, topic, diff }
  };
  localStorage.setItem('qf_active_quiz', JSON.stringify(activeQuiz));
}

function resumeQuiz() {
  const saved = localStorage.getItem('qf_active_quiz');
  if(!saved) return;
  try {
    const data = JSON.parse(saved);
    if(data && data.quizData && data.quizData.length > 0 && data.curQ < data.quizData.length) {
       // Ask user if they want to resume
       if(confirm(`You have an unfinished quiz in progress (${data.meta.subj}). Would you like to resume it?`)){
          quizData = data.quizData;
          curQ = data.curQ;
          score = data.score;
          wrongCount = data.wrongCount;
          questionTimes = data.questionTimes || [];
          selectedOpts = data.selectedOpts || [];
          answered = data.answered || false;
          window._resumingQuiz = true;
          startQuiz(data.meta.subj, data.meta.chapter, data.meta.topic, data.meta.diff);
       } else {
          localStorage.removeItem('qf_active_quiz');
       }
    }
  } catch(e) {
    console.error("Failed to resume quiz", e);
    localStorage.removeItem('qf_active_quiz');
  }
}

function buildQNavGrid(){
  const g=$('qNavGrid');g.innerHTML='';
  quizData.forEach((_,i)=>{
    const b=document.createElement('button');
    b.className='qn-btn';b.textContent=i+1;
    b.setAttribute('aria-label',`Jump to question ${i+1}`);
    b.onclick=()=>jumpTo(i);
    b.id=`qn-${i}`;
    g.appendChild(b);
  });
}

function jumpTo(i){
  if(i===curQ)return;
  curQ=i;answered=false;selectedOpts=[];
  clearInterval(timerInt);
  
  const m = JSON.parse(localStorage.getItem('qf_active_quiz')||'{}').meta || {subj:'Quiz',chapter:'',topic:'',diff:''};
  saveActiveQuiz(m.subj, m.chapter, m.topic, m.diff);
  
  renderQuestion();
}

function renderQuestion(){
  answered=false;selectedOpts=[];
  clearInterval(timerInt);
  const q=quizData[curQ];
  const total=quizData.length;
  // update sidebar
  document.querySelectorAll('.qn-btn').forEach((b,i)=>b.classList.toggle('current',i===curQ));
  $('sRemain').textContent=total-score-wrongCount;
  // build question HTML
  const main=$('quizMain');
  let html=`
    <div style="margin-bottom:16px">
      <div class="prog-bar marg"><div class="prog-fill" style="width:${((curQ)/total)*100}%"></div></div>
    </div>
    <div class="q-header-bar">
      <div class="q-num-badge">Q${curQ+1} / ${total}</div>
      <div class="q-difficulty">${q.type==='single'?'Single Choice':q.type==='multi'?'Multiple Choice':'Fill in Blank'}</div>
    </div>
    <div class="q-card">
      <div class="q-text">
        <button class="tts-btn" onclick="speakText(${JSON.stringify(q.question)})" title="Read aloud" aria-label="Read question aloud">🔊</button>
        <span>${q.question}</span>
      </div>`;
  if(q.type==='single'||q.type==='multi'){
    html+=`<div class="options-list" id="optList">`;
    (q.options||[]).forEach((opt,i)=>{
      html+=`<div class="opt-item" data-idx="${i}" role="${q.type==='single'?'radio':'checkbox'}" tabindex="0" aria-label="Option ${String.fromCharCode(65+i)}: ${opt}">
        <div class="opt-letter">${String.fromCharCode(65+i)}</div>
        <span>${opt}</span>
      </div>`;
    });
    html+=`</div>`;
    if(q.type==='multi') html+=`<div style="font-size:.75rem;color:var(--muted);margin-top:8px">Select all that apply</div>`;
  } else {
    html+=`<div class="fill-area"><input type="text" class="fill-inp" id="fillInp" placeholder="Type your answer…" aria-label="Your answer"><div style="font-size:.75rem;color:var(--muted)">Case-insensitive match</div></div>`;
  }
  html+=`<div class="exp-box" id="expBox"></div></div>
  <div class="q-actions">
    <button class="btn btn-outline" id="skipBtn" aria-label="Skip question">Skip →</button>
    <div style="display:flex;gap:8px">
      <button class="btn btn-primary" id="submitBtn" aria-label="Submit answer">✔ Submit</button>
      <button class="btn btn-success" id="nextBtn" style="display:none" aria-label="Next question">Next →</button>
    </div>
  </div>`;
  main.innerHTML=html;
  // Attach option click listeners
  document.querySelectorAll('.opt-item').forEach(el=>{
    el.addEventListener('click',()=>selectOption(el,q.type));
    el.addEventListener('keydown',e=>{if(e.key===' '||e.key==='Enter'){e.preventDefault();selectOption(el,q.type);}});
  });
  // fill enter
  const fi=$('fillInp');
  if(fi) fi.addEventListener('keydown',e=>{if(e.key==='Enter')doSubmit();});
  $('submitBtn').onclick=doSubmit;
  $('skipBtn').onclick=()=>{
    clearInterval(timerInt);
    const qnBtn=$(`qn-${curQ}`);
    if(qnBtn) qnBtn.classList.add('wrong');
    wrongCount++;
    updateSidebarScore();
    const m = JSON.parse(localStorage.getItem('qf_active_quiz')||'{}').meta || {subj:'Quiz',chapter:'',topic:'',diff:''};
    saveActiveQuiz(m.subj, m.chapter, m.topic, m.diff);
    advanceQuiz();
  };
  $('nextBtn').onclick=advanceQuiz;
  // start timer
  startTimer();
}

function selectOption(el,type){
  if(answered) return;
  const idx=parseInt(el.dataset.idx);
  if(type==='single'){
    document.querySelectorAll('.opt-item').forEach(o=>o.classList.remove('selected'));
    selectedOpts=[idx];
    el.classList.add('selected');
  } else {
    const pos=selectedOpts.indexOf(idx);
    if(pos>-1){selectedOpts.splice(pos,1);el.classList.remove('selected');}
    else{selectedOpts.push(idx);el.classList.add('selected');}
  }
}

function doSubmit(){
  if(answered) return;
  const q=quizData[curQ];
  let correct=false;
  if(q.type==='single'){
    if(selectedOpts.length===0){toast('Please select an option','error');return;}
    correct=selectedOpts[0]===q.correct[0];
  } else if(q.type==='multi'){
    if(selectedOpts.length===0){toast('Select at least one option','error');return;}
    correct=JSON.stringify([...selectedOpts].sort())===JSON.stringify([...(q.correct||[])].sort());
  } else {
    const val=($('fillInp')?.value||'').trim().toLowerCase();
    if(!val){toast('Please type an answer','error');return;}
    const kws=(q.keywords||[q.answer||'']).map(k=>k.toLowerCase().trim());
    correct=kws.some(k=>val===k||val.includes(k)||k.includes(val));
    const fi=$('fillInp');
    if(fi){fi.classList.add(correct?'correct':'wrong');fi.readOnly=true;}
  }
  answered=true;
  clearInterval(timerInt);
  questionTimes.push(timerDur-timerRemain);
  if(correct){score++;}else{wrongCount++;}
  // highlight options
  if(q.type==='single'||q.type==='multi'){
    document.querySelectorAll('.opt-item').forEach(el=>{
      el.classList.add('locked');
      const i=parseInt(el.dataset.idx);
      const isCorrect=(q.correct||[]).includes(i);
      const isSel=selectedOpts.includes(i);
      if(isCorrect) el.classList.add('correct');
      else if(isSel&&!isCorrect) el.classList.add('wrong');
    });
  }
  // explanation
  const eb=$('expBox');
  eb.innerHTML=`<strong>${correct?'✅ Correct!':'❌ Incorrect.'}</strong> ${q.explanation||''}`;
  eb.classList.add('show');
  // update nav button
  const qnBtn=$(`qn-${curQ}`);
  if(qnBtn){qnBtn.classList.remove('current');qnBtn.classList.add(correct?'answered':'wrong');}
  updateSidebarScore();
  
  const m = JSON.parse(localStorage.getItem('qf_active_quiz')||'{}').meta || {subj:'Quiz',chapter:'',topic:'',diff:''};
  saveActiveQuiz(m.subj, m.chapter, m.topic, m.diff);
  
  // show next, hide submit
  $('submitBtn').style.display='none';
  $('skipBtn').style.display='none';
  $('nextBtn').style.display='inline-flex';
  $('nextBtn').textContent=curQ<quizData.length-1?'Next Question →':'See Results';
}

function advanceQuiz(){
  if(curQ<quizData.length-1){curQ++;answered=false;selectedOpts=[];renderQuestion();}
  else{showResults();}
}

function updateSidebarScore(){
  $('sCorrect').textContent=score;
  $('sWrong').textContent=wrongCount;
  $('sRemain').textContent=Math.max(0,quizData.length-score-wrongCount);
}

// ── TIMER ──
function startTimer(){
  timerDur=parseInt($('timerSel')?.value||'0');
  const block=$('timerBlock');
  if(timerDur<=0){block.style.display='none';return;}
  block.style.display='block';
  timerRemain=timerDur;
  updateTimerUI(timerRemain,timerDur);
  timerInt=setInterval(()=>{
    timerRemain--;
    updateTimerUI(timerRemain,timerDur);
    if(timerRemain<=0){clearInterval(timerInt);if(!answered)autoSubmit();}
  },1000);
}
function updateTimerUI(cur,total){
  const pct=(cur/total)*100;
  const col=pct>60?'var(--green)':pct>30?'var(--accent)':'var(--red)';
  $('timerRing').style.background=`conic-gradient(${col} ${pct*3.6}deg,var(--border2) 0)`;
  $('timerRing').style.color=col;
  $('timerVal').textContent=cur+'s';
  $('timerBig').textContent=cur+'s';
  $('timerBig').style.color=col;
}
function autoSubmit(){
  const q=quizData[curQ];
  answered=true;
  document.querySelectorAll('.opt-item').forEach(el=>{
    el.classList.add('locked');
    const i=parseInt(el.dataset.idx);
    if((q.correct||[]).includes(i)) el.classList.add('correct');
  });
  const fi=$('fillInp');if(fi){fi.classList.add('wrong');fi.readOnly=true;}
  wrongCount++;
  const eb=$('expBox');
  eb.innerHTML=`<strong>⏰ Time's up!</strong> ${q.explanation||''}`;
  eb.classList.add('show');
  const qnBtn=$(`qn-${curQ}`);
  if(qnBtn){qnBtn.classList.remove('current');qnBtn.classList.add('wrong');}
  updateSidebarScore();
  
  const m = JSON.parse(localStorage.getItem('qf_active_quiz')||'{}').meta || {subj:'Quiz',chapter:'',topic:'',diff:''};
  saveActiveQuiz(m.subj, m.chapter, m.topic, m.diff);
  
  $('submitBtn').style.display='none';
  $('skipBtn').style.display='none';
  $('nextBtn').style.display='inline-flex';
  $('nextBtn').textContent=curQ<quizData.length-1?'Next Question →':'See Results';
}

// ── TTS ──
function speakText(t){
  if(!window.speechSynthesis)return;
  window.speechSynthesis.cancel();
  window.speechSynthesis.speak(new SpeechSynthesisUtterance(t));
}
window.speakText=speakText;
window.quickAsk=function(q){$('aiInp').value=q;sendAIMsg();};

// ── RESULTS ──
function setupResults(){
  $('regenerateBtn').onclick=generateQuiz;
  $('newTopicBtn').onclick=()=>goStage('setup');
}
function showResults(){
  goStage('results');
  const total=quizData.length;
  const pct=Math.round((score/total)*100);
  // donut
  $('scoreDonut').style.background=`conic-gradient(var(--primary) ${pct*3.6}deg, var(--border2) 0)`;
  $('scorePct').textContent=pct+'%';
  const pass=pct>=60;
  $('passBadge').textContent=pass?'🏆 PASSED':'📚 KEEP GOING';
  $('passBadge').className='pass-badge '+(pass?'pass':'fail');
  $('resultTitle').textContent=pass?'Great Work!':'Don\'t Give Up!';
  $('resultDesc').textContent=`You answered ${score} of ${total} questions correctly.`;
  $('sdCorrect').textContent=score;
  $('sdWrong').textContent=wrongCount;
  $('sdTotal').textContent=total;
  const avgT=questionTimes.length?Math.round(questionTimes.reduce((a,b)=>a+b,0)/questionTimes.length):0;
  $('sdTime').textContent=avgT?avgT+'s':'—';
  // review
  const rl=$('reviewList');
  rl.innerHTML=quizData.map((q,i)=>{
    const ans=q.type==='fill'?`"${q.answer||'—'}"`:((q.correct||[]).map(c=>`${String.fromCharCode(65+c)}. ${(q.options||[])[c]||''}`).join(', '));
    return `<div class="rev-item"><div class="rev-q">Q${i+1}. ${q.question}</div><div class="rev-ans">Correct: <strong>${ans}</strong></div><div class="rev-exp">${q.explanation||''}</div></div>`;
  }).join('');
  
  // save stats
  quizzesTaken++;scores.push(pct);
  const pts=score*10+(pct>=80?50:pct>=60?20:0);
  totalPts+=pts;
  
  // save to history
  quizHistory.unshift({
    subj: window._lastSubj || 'Quiz',
    chapter: window._lastChapter || '',
    diff: window._lastDiff || '',
    score: score,
    total: total,
    pct: pct,
    date: Date.now(),
    quizData: JSON.parse(JSON.stringify(quizData)),
    selectedOpts: JSON.parse(JSON.stringify(selectedOpts))
  });
  if(quizHistory.length>50) quizHistory=quizHistory.slice(0,50); // keep last 50
  localStorage.setItem('qf_history',JSON.stringify(quizHistory));
  
  localStorage.setItem('qf_qt',quizzesTaken);
  localStorage.setItem('qf_scores',JSON.stringify(scores.slice(-20)));
  localStorage.setItem('qf_pts',totalPts);
  localStorage.removeItem('qf_active_quiz'); // clear active quiz
  updateHomeStats();
}

function updateHomeStats(){
  $('quizzesTaken').getContext ? null : $('quizzesTaken').textContent=quizzesTaken;
  if(scores.length){
    const avg=Math.round(scores.reduce((a,b)=>a+b,0)/scores.length);
    $('avgScore').textContent=avg+'%';
  }
  $('yourScore').textContent=totalPts+' pts';
  
  const al=$('activityList');
  if(!al) return;
  if(quizHistory.length===0){
    al.innerHTML=`<div class="act-item"><div class="act-icon orange">🎯</div><div class="act-lbl">Start your first quiz to see activity!</div><div class="act-time"></div></div>`;
  } else {
    al.innerHTML=quizHistory.slice(0,5).map(h=>{
      const isPass=h.pct>=60;
      const dateStr=new Date(h.date).toLocaleDateString(undefined, {month:'short',day:'numeric'});
      return `<div class="act-item" style="cursor:pointer" onclick="showPastQuiz(${h.date})">
        <div class="act-icon ${isPass?'green':'orange'}">${isPass?'✅':'🎯'}</div>
        <div class="act-lbl">${h.subj} ${h.chapter?`– ${h.chapter}`:''} <span class="badge badge-${h.diff?h.diff.toLowerCase():'medium'}">${h.diff||'Mixed'}</span></div>
        <div class="act-time">${h.score}/${h.total} (${h.pct}%) · ${dateStr}</div>
      </div>`;
    }).join('');
  }
}

// ── ANALYTICS / HISTORY ──
function showAnalytics() {
  let mod = $('analyticsModal');
  if(!mod){
    document.body.insertAdjacentHTML('beforeend', `
    <div class="modal-ov hidden" id="analyticsModal" style="z-index:9999">
      <div class="modal" style="max-width:700px; width:90%; max-height:85vh; display:flex; flex-direction:column;">
        <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:16px">
          <h2 style="margin:0">📊 Score Analytics & History</h2>
          <button class="btn btn-ghost" onclick="document.getElementById('analyticsModal').classList.add('hidden')" style="font-size:1.2rem; padding:4px 8px">×</button>
        </div>
        <div class="home-stats" style="margin-bottom:16px; background:var(--bg); padding:12px; border-radius:12px">
            <div class="stat-item"><div class="stat-val">${quizzesTaken}</div><div class="stat-lbl">Quizzes Taken</div></div>
            <div class="stat-item"><div class="stat-val">${scores.length?Math.round(scores.reduce((a,b)=>a+b,0)/scores.length):0}%</div><div class="stat-lbl">Overall Accuracy</div></div>
            <div class="stat-item"><div class="stat-val">${totalPts}</div><div class="stat-lbl">Total Points</div></div>
        </div>
        <div style="flex:1; overflow-y:auto; padding-right:8px">
          <table style="width:100%; text-align:left; border-collapse:collapse; font-size:0.9rem">
            <thead>
              <tr style="border-bottom:1px solid var(--border2); color:var(--muted)">
                <th style="padding:12px 8px; font-weight:600">Date</th>
                <th style="padding:12px 8px; font-weight:600">Topic</th>
                <th style="padding:12px 8px; font-weight:600">Difficulty</th>
                <th style="padding:12px 8px; font-weight:600; text-align:right">Score</th>
                <th style="padding:12px 8px; font-weight:600; text-align:right">Action</th>
              </tr>
            </thead>
            <tbody id="analyticsTableBody"></tbody>
          </table>
        </div>
      </div>
    </div>`);
    mod = $('analyticsModal');
  }
  
  const tb = $('analyticsTableBody');
  if(quizHistory.length === 0){
    tb.innerHTML = `<tr><td colspan="4" style="text-align:center; padding:24px; color:var(--muted)">No quizzes taken yet. Generate a quiz to start tracking your performance!</td></tr>`;
  } else {
    tb.innerHTML = quizHistory.map(h=>{
      const d = new Date(h.date);
      const isPass = h.pct>=60;
      return `<tr style="border-bottom:1px solid var(--border2);">
        <td style="padding:12px 8px; color:var(--muted)">${d.toLocaleDateString()} ${d.toLocaleTimeString([],{hour:'2-digit',minute:'2-digit'})}</td>
        <td style="padding:12px 8px; max-width:250px; overflow:hidden; text-overflow:ellipsis; white-space:nowrap" title="${h.subj} › ${h.chapter}">
          <strong>${h.subj}</strong>${h.chapter?`<br><span style="color:var(--muted);font-size:0.8rem">${h.chapter}</span>`:''}
        </td>
        <td style="padding:12px 8px"><span class="badge badge-${h.diff?h.diff.toLowerCase():'medium'}">${h.diff||'Mixed'}</span></td>
        <td style="padding:12px 8px; text-align:right; font-weight:600; color:var(${isPass?'--green':'--red'})">
          ${h.score}/${h.total} (${h.pct}%)
        </td>
        <td style="padding:12px 8px; text-align:right">
          <button class="btn btn-outline" style="padding:4px 8px; font-size:0.75rem" onclick="showPastQuiz(${h.date})">👁️ View</button>
        </td>
      </tr>`;
    }).join('');
  }
  
  mod.classList.remove('hidden');
}

window.showPastQuiz = function(dateId) {
  const h = quizHistory.find(x => x.date === dateId);
  if(!h || !h.quizData) {
    toast('Detailed data is not available for this legacy quiz.', 'error');
    return;
  }
  
  let mod = $('pastQuizModal');
  if(!mod) {
    document.body.insertAdjacentHTML('beforeend', `
    <div class="modal-ov hidden" id="pastQuizModal" style="z-index:99999">
      <div class="modal" style="max-width:800px; width:95%; max-height:90vh; display:flex; flex-direction:column; padding:24px;">
        <div style="display:flex; justify-content:space-between; align-items:flex-start; margin-bottom:16px">
          <div>
            <h2 id="pqTitle" style="margin:0 0 4px 0">Quiz Review</h2>
            <div id="pqMeta" style="font-size:0.85rem; color:var(--muted)"></div>
          </div>
          <button class="btn btn-ghost" onclick="document.getElementById('pastQuizModal').classList.add('hidden')" style="font-size:1.2rem; padding:4px 8px">×</button>
        </div>
        <div id="pqReviewList" class="review-list" style="flex:1; overflow-y:auto; padding-right:8px; display:flex; flex-direction:column; gap:12px;"></div>
      </div>
    </div>`);
    mod = $('pastQuizModal');
  }
  
  const d = new Date(h.date);
  $('pqTitle').textContent = `${h.subj} ${h.chapter ? '– ' + h.chapter : ''}`;
  $('pqMeta').textContent = `Score: ${h.score}/${h.total} (${h.pct}%) • ${d.toLocaleDateString()} ${d.toLocaleTimeString([],{hour:'2-digit',minute:'2-digit'})}`;
  
  const rl = $('pqReviewList');
  rl.innerHTML = h.quizData.map((q, i) => {
    // Generate text for the correct answer
    const correctStr = q.type === 'fill' ? `"${q.answer||'—'}"` : ((q.correct||[]).map(c=>`${String.fromCharCode(65+c)}. ${(q.options||[])[c]||''}`).join(', '));
    // Determine user's selection
    let userStr = 'Skipped / None';
    const userSel = h.selectedOpts[i];
    let isCorrect = false;
    
    if (q.type === 'fill') {
      if (userSel != null && userSel.trim() !== '') {
        userStr = `"${userSel}"`;
        isCorrect = userSel.trim().toLowerCase() === (q.answer||'').toLowerCase();
      }
    } else { // multiple/single choice
      if (userSel && userSel.length > 0) {
         userStr = userSel.map(c=>`${String.fromCharCode(65+c)}. ${(q.options||[])[c]||''}`).join(', ');
         // Simple equality check for arrays
         if (q.correct && q.correct.length === userSel.length) {
            isCorrect = q.correct.slice().sort().join(',') === userSel.slice().sort().join(',');
         }
      }
    }
    
    return `<div class="rev-item ${isCorrect ? 'c' : 'w'}" style="background:var(--surface2);">
      <div class="rev-q">Q${i+1}. ${q.question}</div>
      <div style="font-size:0.85rem; margin-bottom:8px;">
        <div style="display:flex;justify-content:space-between;margin-bottom:2px">
          <span style="color:var(--muted)">Your Answer:</span>
          <span style="font-weight:600; color:var(${isCorrect ? '--green' : '--red'})">${userStr}</span>
        </div>
        <div style="display:flex;justify-content:space-between;">
          <span style="color:var(--muted)">Correct Answer:</span>
          <span style="font-weight:600;">${correctStr}</span>
        </div>
      </div>
      <div class="rev-exp">${q.explanation||''}</div>
    </div>`;
  }).join('');
  
  mod.classList.remove('hidden');
}

// ── COLLABORATION ──
let currentRoomName = '';

function setupCollab(){
  let customRooms = JSON.parse(localStorage.getItem('qf_rooms')||'[]');
  const rooms=[
    {name:'📐 Mathematics',members:12,color:'#ff6b00'},
    {name:'🔬 Science',members:8,color:'#22c55e'},
    {name:'📜 History',members:5,color:'#3b82f6'},
    {name:'💻 Computer Science',members:15,color:'#a855f7'},
    ...customRooms
  ];
  const rl=$('roomList');
  if(rl){
    rl.innerHTML=rooms.map((r,i)=>`
      <div class="room-card ${i===0?'active':''}" onclick="joinRoom(this,'${r.name}')">
        <div class="room-name">${r.name}</div>
        <div class="room-meta"><div class="room-dot" style="background:${r.color}"></div>${r.members} online</div>
      </div>`).join('') + `
      <button class="btn btn-outline" style="width:100%; margin-top:8px; font-size:0.8rem; border-style:dashed" onclick="createRoom()">+ Create Room</button>`;
  }
  
  $('groupSendBtn').onclick=sendGroupMsg;
  $('groupChatInp').onkeydown=e=>{if(e.key==='Enter')sendGroupMsg();};
  $('saveNotesBtn').onclick=()=>{
    localStorage.setItem('qf_notes',$('sharedNotes').value);
    toast('Notes saved!');
  };
  renderSysNotes();
  
  // Join first room by default if available
  const firstRoom = document.querySelector('.room-card');
  if(firstRoom) joinRoom(firstRoom, rooms[0].name);
}

// ── SYSTEM NOTES ──
let sysNotes = JSON.parse(localStorage.getItem('qf_sys_notes')||'[]');

window.handleSysNoteUpload = function(e){
   const file = e.target.files[0];
   if(!file) return;
   const reader = new FileReader();
   reader.onload = function(evt) {
      const content = evt.target.result;
      const note = {
         id: 'note_'+Date.now(),
         name: file.name,
         content: content,
         date: Date.now()
      };
      sysNotes.push(note);
      localStorage.setItem('qf_sys_notes', JSON.stringify(sysNotes));
      renderSysNotes();
      toast('Note added successfully');
      e.target.value = ''; // clear input
   };
   reader.readAsText(file);
};

window.renderSysNotes = function(){
   const sl = $('systemNotesList');
   if(!sl) return;
   if(sysNotes.length === 0){
      sl.innerHTML = `<div style="font-size:0.75rem; color:var(--muted); text-align:center; padding:8px 0; border:1px dashed var(--border2); border-radius:4px">No system notes uploaded</div>`;
      return;
   }
   
   sl.innerHTML = sysNotes.map(n => `
      <div style="background:var(--surface2); border:1px solid var(--border2); border-radius:4px; padding:8px; display:flex; flex-direction:column; gap:6px;">
         <div style="font-size:0.85rem; font-weight:600; white-space:nowrap; overflow:hidden; text-overflow:ellipsis;" title="${n.name}">${n.name}</div>
         <div style="display:flex; gap:6px;">
            <button class="btn btn-outline" style="flex:1; padding:2px 0; font-size:0.75rem" onclick="readSysNote('${n.id}')">Read</button>
            <button class="btn btn-primary" style="flex:1; padding:2px 0; font-size:0.75rem" onclick="downloadSysNote('${n.id}')">Download</button>
            <button class="btn btn-ghost" style="padding:2px 6px; font-size:0.75rem; color:var(--red)" onclick="delSysNote('${n.id}')">×</button>
         </div>
      </div>
   `).join('');
};

window.readSysNote = function(id) {
   const n = sysNotes.find(x => x.id === id);
   if(!n) return;
   // Create or show modal
   let mod = $('sysNoteModal');
   if(!mod) {
      document.body.insertAdjacentHTML('beforeend', `
         <div class="modal-ov hidden" id="sysNoteModal" style="z-index:99999;">
            <div class="modal" style="max-width:800px; width:95%; display:flex; flex-direction:column; max-height:90vh;">
               <div style="display:flex; justify-content:space-between; align-items:center; border-bottom:1px solid var(--border); padding-bottom:12px; margin-bottom:16px;">
                  <h3 id="snTitle" style="margin:0">Note</h3>
                  <button class="btn btn-ghost" onclick="document.getElementById('sysNoteModal').classList.add('hidden')" style="font-size:1.2rem; padding:4px 8px">×</button>
               </div>
               <div id="snContent" style="flex:1; overflow-y:auto; background:var(--surface2); padding:16px; border-radius:6px; font-family:'JetBrains Mono', monospace; font-size:0.85rem; white-space:pre-wrap;">
               </div>
            </div>
         </div>
      `);
      mod = $('sysNoteModal');
   }
   $('snTitle').textContent = n.name;
   $('snContent').textContent = n.content;
   mod.classList.remove('hidden');
};

window.downloadSysNote = function(id) {
   const n = sysNotes.find(x => x.id === id);
   if(!n) return;
   const blob = new Blob([n.content], { type: 'text/plain' });
   const url = URL.createObjectURL(blob);
   const a = document.createElement('a');
   a.href = url;
   a.download = n.name;
   document.body.appendChild(a);
   a.click();
   document.body.removeChild(a);
   URL.revokeObjectURL(url);
};

window.delSysNote = function(id) {
   if(confirm('Are you sure you want to delete this note?')) {
      sysNotes = sysNotes.filter(x => x.id !== id);
      localStorage.setItem('qf_sys_notes', JSON.stringify(sysNotes));
      renderSysNotes();
   }
};

window.joinRoom=function(el,name){
  document.querySelectorAll('.room-card').forEach(r=>r.classList.remove('active'));
  el.classList.add('active');
  currentRoomName = name;
  
  // Load Members
  let members = JSON.parse(localStorage.getItem(`qf_room_${name}_mems`) || 'null');
  if (!members) {
    members=[
      {name:'Alex K.',col:'#ff6b00'},{name:'Priya M.',col:'#22c55e'},
      {name:'Sam R.',col:'#3b82f6'},{name:'You',col:'#a855f7'}
    ];
    localStorage.setItem(`qf_room_${name}_mems`, JSON.stringify(members));
  }
  
  const ml=$('memberList');
  if(ml) {
    ml.innerHTML=members.map(m=>`<div class="member"><div class="av" style="background:${m.col}20;border:1px solid ${m.col};color:${m.col}">${m.name[0]}</div>${m.name}</div>`).join('') 
       + `<button class="btn btn-ghost" style="width:100%; margin-top:4px; font-size:0.75rem; color:var(--primary)" onclick="addRoomMember()">+ Add Member</button>`;
  }
  
  // Load Chat
  const w=$('groupChatMsgs');
  if(w) w.innerHTML = '';
  
  let msgs = JSON.parse(localStorage.getItem(`qf_room_${name}_msgs`) || 'null');
  if (!msgs) {
    msgs=[
      {u:'Alex K.',t:`Welcome to the ${name} study room!`,me:false},
      {u:'System',t:`📌 You joined ${name}`,me:false}
    ];
    localStorage.setItem(`qf_room_${name}_msgs`, JSON.stringify(msgs));
  }
  
  msgs.forEach(m => {
    if (m.u === 'System') appendGroupMsg(m.u, m.t, false, true);
    else appendGroupMsg(m.u, m.t, m.me, true);
  });
};

window.addRoomMember = function() {
  const mName = prompt("Enter the new member's name:");
  if(!mName || !currentRoomName) return;
  let members = JSON.parse(localStorage.getItem(`qf_room_${currentRoomName}_mems`) || '[]');
  const colors = ['#ef4444', '#3b82f6', '#22c55e', '#a855f7', '#f59e0b', '#ec4899'];
  members.push({name: mName, col: colors[Math.floor(Math.random()*colors.length)]});
  localStorage.setItem(`qf_room_${currentRoomName}_mems`, JSON.stringify(members));
  
  // Re-render members
  const ml=$('memberList');
  if(ml) {
    ml.innerHTML=members.map(m=>`<div class="member"><div class="av" style="background:${m.col}20;border:1px solid ${m.col};color:${m.col}">${m.name[0]}</div>${m.name}</div>`).join('') 
       + `<button class="btn btn-ghost" style="width:100%; margin-top:4px; font-size:0.75rem; color:var(--primary)" onclick="addRoomMember()">+ Add Member</button>`;
  }
  // System message
  const sysMsg = {u: 'System', t: `👋 ${mName} joined the room`, me: false};
  let msgs = JSON.parse(localStorage.getItem(`qf_room_${currentRoomName}_msgs`) || '[]');
  msgs.push(sysMsg);
  localStorage.setItem(`qf_room_${currentRoomName}_msgs`, JSON.stringify(msgs));
  appendGroupMsg(sysMsg.u, sysMsg.t, false, true);
  toast(mName + ' added to room!');
};

window.createRoom = function() {
  const rName = prompt("Enter a name for your Study Room:");
  if(!rName) return;
  let customRooms = JSON.parse(localStorage.getItem('qf_rooms')||'[]');
  customRooms.push({name: rName, members: 1, color: '#eab308'});
  localStorage.setItem('qf_rooms', JSON.stringify(customRooms));
  setupCollab(); // re-render list
  const cards = document.querySelectorAll('.room-card');
  if(cards.length > 0) joinRoom(cards[cards.length-1], rName);
  toast('Study room created!');
};

function sendGroupMsg(){
  const inp=$('groupChatInp');
  const txt=inp.value.trim();if(!txt || !currentRoomName) return;
  inp.value='';
  
  const myMsg = {u: 'You', t: txt, me: true};
  let msgs = JSON.parse(localStorage.getItem(`qf_room_${currentRoomName}_msgs`) || '[]');
  msgs.push(myMsg);
  localStorage.setItem(`qf_room_${currentRoomName}_msgs`, JSON.stringify(msgs));
  appendGroupMsg(myMsg.u, myMsg.t, myMsg.me, true);
  
  const replies=['Good point! 👍','Interesting thought!','Can you explain more?','That\'s exactly what I was thinking!','Thanks for sharing 🙌','Makes total sense!'];
  let members = JSON.parse(localStorage.getItem(`qf_room_${currentRoomName}_mems`) || '[]');
  let names = members.filter(m => m.name !== 'You').map(m => m.name);
  if (names.length === 0) names = ['System'];
  
  setTimeout(()=>{
    const repName = names[Math.floor(Math.random()*names.length)];
    const repTxt = replies[Math.floor(Math.random()*replies.length)];
    const theirMsg = {u: repName, t: (repName==='System' ? 'I agree!' : repTxt), me: false};
    msgs.push(theirMsg);
    localStorage.setItem(`qf_room_${currentRoomName}_msgs`, JSON.stringify(msgs));
    appendGroupMsg(theirMsg.u, theirMsg.t, theirMsg.me, true);
  },700+Math.random()*600);
}

function appendGroupMsg(user,txt,me,isHistoryLoad){
  const w=$('groupChatMsgs');if(!w)return;
  const d=document.createElement('div');
  d.className=`chat-msg ${me?'me':'them'}`;
  d.innerHTML=me?txt:`<div class="msg-user">${user}</div>${txt}`;
  w.appendChild(d);
  if (isHistoryLoad || !isHistoryLoad) w.scrollTop=w.scrollHeight;
}

function loadNotes(){
  const saved=localStorage.getItem('qf_notes');
  if(saved&&$('sharedNotes')) $('sharedNotes').value=saved;
}

// ── WHITEBOARD ──
function setupWhiteboard(){
  const canvas=$('wbCanvas');if(!canvas)return;
  const ctx=canvas.getContext('2d');
  function resize(){
    const par=canvas.parentElement;
    canvas.width=par.clientWidth;
    canvas.height=par.clientHeight - 48; // subtract toolbar height
    ctx.strokeStyle=currentColor;ctx.lineWidth=currentSize;
    ctx.lineCap='round';ctx.lineJoin='round';
  }
  let currentColor='#ff6b00',currentSize=4;
  setTimeout(resize,100);
  window.addEventListener('resize',resize);

  function getPos(e){
    const r=canvas.getBoundingClientRect();
    const src=e.touches?e.touches[0]:e;
    return{x:src.clientX-r.left, y:src.clientY-r.top};
  }
  canvas.addEventListener('mousedown',e=>{drawing=true;const p=getPos(e);lastX=p.x;lastY=p.y;});
  canvas.addEventListener('mousemove',e=>{
    if(!drawing)return;const p=getPos(e);
    if(eraserMode){ctx.clearRect(p.x-currentSize*2,p.y-currentSize*2,currentSize*4,currentSize*4);}
    else{ctx.beginPath();ctx.moveTo(lastX,lastY);ctx.lineTo(p.x,p.y);ctx.strokeStyle=currentColor;ctx.lineWidth=currentSize;ctx.stroke();}
    lastX=p.x;lastY=p.y;
  });
  canvas.addEventListener('mouseup',()=>drawing=false);
  canvas.addEventListener('mouseleave',()=>drawing=false);
  canvas.addEventListener('touchstart',e=>{e.preventDefault();drawing=true;const p=getPos(e);lastX=p.x;lastY=p.y;},{passive:false});
  canvas.addEventListener('touchmove',e=>{
    e.preventDefault();if(!drawing)return;const p=getPos(e);
    if(eraserMode){ctx.clearRect(p.x-currentSize*2,p.y-currentSize*2,currentSize*4,currentSize*4);}
    else{ctx.beginPath();ctx.moveTo(lastX,lastY);ctx.lineTo(p.x,p.y);ctx.strokeStyle=currentColor;ctx.lineWidth=currentSize;ctx.stroke();}
    lastX=p.x;lastY=p.y;
  },{passive:false});
  canvas.addEventListener('touchend',()=>drawing=false);
  
  // Toolbar controls
  const pen = $('penBtn'), erase = $('eraserBtn'), clr = $('colorPicker'), sz = $('brushSize'), clear = $('clearCanvas');
  if(pen) pen.onclick=()=>{eraserMode=false; pen.classList.add('btn-primary'); pen.classList.remove('btn-ghost'); erase.classList.add('btn-ghost'); erase.classList.remove('btn-primary');};
  if(erase) erase.onclick=()=>{eraserMode=true; erase.classList.add('btn-primary'); erase.classList.remove('btn-ghost'); pen.classList.add('btn-ghost'); pen.classList.remove('btn-primary');};
  if(clr) clr.oninput=e=>{currentColor=e.target.value;ctx.strokeStyle=currentColor;};
  if(sz) sz.oninput=e=>{currentSize=e.target.value;ctx.lineWidth=currentSize;};
  if(clear) clear.onclick=()=>{ctx.clearRect(0,0,canvas.width,canvas.height);};
  
  // Set initial active state
  if(pen) { pen.classList.add('btn-primary'); pen.classList.remove('btn-ghost'); }
}

// ── AI CHAT ──
function setupAIChat(){
  $('aiSendBtn').onclick=sendAIMsg;
  $('aiInp').onkeydown=e=>{if(e.key==='Enter')sendAIMsg();};
  // Welcome message
  setTimeout(()=>{
    if($('aiMsgs')&&$('aiMsgs').children.length===0){
      addAIMsg('model','👋 Hi! I\'m your AI study assistant powered by Google Gemini. Ask me anything — I\'ll explain concepts, give examples, and help you understand any topic clearly!');
    }
  },300);
}

function addAIMsg(role,text){
  const w=$('aiMsgs');if(!w)return;
  const d=document.createElement('div');
  d.className=`ai-msg ${role==='user'?'user':''}`;
  d.innerHTML=`
    <div class="ai-av ${role==='model'?'bot':'user'}">${role==='model'?'🤖':'👤'}</div>
    <div class="ai-bubble">${text.replace(/\n/g,'<br>')}</div>`;
  w.appendChild(d);
  w.scrollTop=w.scrollHeight;
}

function showTyping(){
  const w=$('aiMsgs');if(!w)return;
  const d=document.createElement('div');
  d.className='ai-msg';d.id='aiTyping';
  d.innerHTML=`<div class="ai-av bot">🤖</div><div class="ai-bubble"><div class="typing"><span></span><span></span><span></span></div></div>`;
  w.appendChild(d);w.scrollTop=w.scrollHeight;
  return d;
}

async function sendAIMsg(){
  const inp=$('aiInp');const txt=inp.value.trim();if(!txt)return;
  inp.value='';
  addAIMsg('user',txt);
  chatHistory.push({role:'user',content:txt});
  const typing=showTyping();
  try{
    const resp=await callGemini(
      chatHistory,
      'You are an intelligent educational assistant helping students learn. Answer questions clearly and concisely. Give step-by-step explanations where helpful. Include examples. Be encouraging. Keep responses under 250 words.'
    );
    typing.remove();
    addAIMsg('model',resp);
    chatHistory.push({role:'model',content:resp});
    if(chatHistory.length>20) chatHistory=chatHistory.slice(-20);
  }catch(e){
    typing.remove();
    addAIMsg('model','⚠️ '+(e.message||'Could not connect to Gemini. Please check your API key in Settings.'));
  }
}
window.sendAIMsg=sendAIMsg;

// ── ACCESSIBILITY (FIXED) ──
let a11yJustOpened = false;
function setupAccessibility(){
  const btn = $('a11yBtn');
  const panel = $('a11yPanel');

  // Stop panel clicks from bubbling to document
  panel.addEventListener('click', e => e.stopPropagation());

  btn.addEventListener('click', e => {
    e.stopPropagation();
    const isOpen = panel.style.display === 'block';
    panel.style.display = isOpen ? 'none' : 'block';
    if (!isOpen) { a11yJustOpened = true; setTimeout(() => a11yJustOpened = false, 50); }
  });

  document.addEventListener('click', () => {
    if (!a11yJustOpened) panel.style.display = 'none';
  });

  makeSwitch('swDys','dyslexia','qf_a11y_dys', () => loadDyslexicFont());
  makeSwitch('swHC','hi-contrast','qf_a11y_hc');
  makeSwitch('swLT','large-text','qf_a11y_lt');
}

function makeSwitch(id, cls, key, cb){
  const sw = $(id); if(!sw) return;
  const on = localStorage.getItem(key) === '1';
  if(on){ sw.classList.add('on'); sw.setAttribute('aria-checked','true'); document.body.classList.add(cls); if(cb) cb(); }
  function toggle(){
    const active = sw.classList.toggle('on');
    sw.setAttribute('aria-checked', String(active));
    document.body.classList.toggle(cls, active);
    localStorage.setItem(key, active ? '1' : '0');
    if(active && cb) cb();
  }
  sw.addEventListener('click', e => { e.stopPropagation(); toggle(); });
  sw.addEventListener('keydown', e => { if(e.key === ' '){ e.preventDefault(); e.stopPropagation(); toggle(); }});
}

function loadDyslexicFont(){
  if(document.getElementById('dyslexicFont')) return;
  const l = document.createElement('link');
  l.id = 'dyslexicFont'; l.rel = 'stylesheet';
  l.href = 'https://fonts.cdnfonts.com/css/opendyslexic';
  document.head.appendChild(l);
}

// ── QUIZ SHARING SYSTEM ──
let currentShareCode = '';
const CODE_STORE_KEY = 'qf_shared_quizzes';

function setupSharing(){
  // Share tab button in navbar
  $('shareTabBtn').onclick = () => {
    openShareModal();
  };
  // Share button in results
  $('shareResultBtn').onclick = openShareModal;

  $('closeShareBtn').onclick = () => $('shareModal').classList.add('hidden');
  $('copyLinkBtn').onclick = () => {
    navigator.clipboard.writeText($('shareUrlDisplay').textContent).then(()=>toast('Link copied!')).catch(()=>toast('Copy failed','error'));
  };
  $('copyCodeBtn').onclick = () => {
    navigator.clipboard.writeText(currentShareCode).then(()=>toast('Code copied!')).catch(()=>toast('Copy failed','error'));
  };
  $('joinByCodeBtn').onclick = joinByCode;
  $('joinCodeInp').onkeydown = e => { if(e.key==='Enter') joinByCode(); };

  // Join overlay actions
  $('joinDismissBtn').onclick = () => $('joinOverlay').classList.add('hidden');
  $('joinStartBtn').onclick = () => {
    $('joinOverlay').classList.add('hidden');
    // quizData is already loaded from hash, kick off quiz
    if(quizData.length) startQuiz(window._joinMeta?.subj||'Quiz', window._joinMeta?.chapter||'', window._joinMeta?.topic||'', window._joinMeta?.diff||'');
  };

  // Check URL hash on load
  checkURLHash();
}

function genCode(){
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  return Array.from({length:6}, () => chars[Math.floor(Math.random()*chars.length)]).join('');
}

function openShareModal(){
  const mTitle = $('shareModal').querySelector('h2');
  const mDesc = $('shareModal').querySelector('p');

  if(quizData && quizData.length > 0){
    currentShareCode = genCode();
    const meta = {
      subj: window._lastSubj||'Quiz',
      chapter: window._lastChapter||'',
      topic: window._lastTopic||'',
      diff: window._lastDiff||''
    };
    const payload = { code: currentShareCode, meta, questions: quizData };
    const b64 = btoa(encodeURIComponent(JSON.stringify(payload)).replace(/%([0-9A-F]{2})/g, function(match, p1) {
        return String.fromCharCode('0x' + p1);
    }));

    const store = JSON.parse(localStorage.getItem(CODE_STORE_KEY)||'{}');
    store[currentShareCode] = b64;
    localStorage.setItem(CODE_STORE_KEY, JSON.stringify(store));

    const shareURL = `${location.origin}${location.pathname}#quiz=${b64}`;
    $('shareCodeDisplay').textContent = currentShareCode;
    $('shareUrlDisplay').textContent = shareURL;
    if(mTitle) mTitle.textContent = '🔗 Share This Quiz';
    if(mDesc) mDesc.textContent = 'Share a link or 6-digit code so others can take this exact quiz.';
    $('shareModal').classList.remove('hidden');
  } else {
    // Share config logic
    const t = $('topicText').value.trim();
    if(!t) return toast('Enter a topic first to share the generator link!','error');
    
    const cfg = {
      s: $('topicSubj').value, t: t, d: $('diffSel').value, 
      c: $('countSel').value, o: $('timerSel').value,
      f: Array.from(document.querySelectorAll('.fmt-card.active')).map(ex=>ex.dataset.fmt)
    };
    
    const b64 = btoa(encodeURIComponent(JSON.stringify(cfg)).replace(/%([0-9A-F]{2})/g, function(match, p1) {
        return String.fromCharCode('0x' + p1);
    }));
    
    currentShareCode = 'CONFIG'; 
    const shareURL = `${location.origin}${location.pathname}#cfg=${b64}`;
    $('shareCodeDisplay').textContent = 'LINK ONLY';
    $('shareUrlDisplay').textContent = shareURL;
    if(mTitle) mTitle.textContent = '🔗 Share Generator';
    if(mDesc) mDesc.textContent = 'Send this link to friends so they can generate a quiz with the same topic!';
    $('shareModal').classList.remove('hidden');
  }
}

function checkURLHash(){
  const hash = location.hash;
  if(!hash) return;
  
  if(hash.startsWith('#quiz=')) {
    try{
      const b64 = hash.slice(6);
      const payload = JSON.parse(decodeURIComponent(Array.prototype.map.call(atob(b64), function(c) {
          return '%' + ('00' + c.charCodeAt(0).toString(16)).slice(-2);
      }).join('')));
      
      window._joinMeta = payload.meta;
      quizData = payload.questions;
      $('joinCodeDisplay').textContent = payload.code||'LINK';
      $('joinMeta').textContent = `${payload.meta.subj} - ${payload.meta.chapter||payload.meta.topic}`;
      $('joinOverlay').classList.remove('hidden');
      
      // Clean url visually
      history.replaceState(null, null, ' ');
    }catch(e){
      console.error(e);
      toast('Invalid or corrupted quiz link!','error');
    }
  } else if (hash.startsWith('#cfg=')) {
    try {
      const b64 = hash.slice(5);
      const cfg = JSON.parse(decodeURIComponent(Array.prototype.map.call(atob(b64), function(c) {
          return '%' + ('00' + c.charCodeAt(0).toString(16)).slice(-2);
      }).join('')));
      
      goStage('setup');
      if($('topicSubj')) $('topicSubj').value = cfg.s || 'Mathematics';
      if($('topicText')) $('topicText').value = cfg.t || '';
      if($('diffSel')) $('diffSel').value = cfg.d || 'Medium';
      if($('countSel')) $('countSel').value = cfg.c || '10';
      if($('timerSel')) $('timerSel').value = cfg.o || '15s';
      if(cfg.f && cfg.f.length) {
        document.querySelectorAll('.fmt-card').forEach(fc=>fc.classList.remove('active'));
        cfg.f.forEach(f=>{
          const el = document.querySelector(`.fmt-card[data-fmt="${f}"]`);
          if(el) el.classList.add('active');
        });
      }
      history.replaceState(null, null, ' ');
      toast('Topic loaded! Click Generate when ready.');
    } catch(e) {
      console.error(e);
      toast('Invalid config link!','error');
    }
  }
}

function joinByCode(){
  const code = ($('joinCodeInp').value||'').trim().toUpperCase().replace(/[^A-Z0-9]/g,'');
  if(code.length<4){ toast('Enter a valid quiz code','error'); return; }
  const store = JSON.parse(localStorage.getItem(CODE_STORE_KEY)||'{}');
  const b64 = store[code];
  if(!b64){ toast('Code not found. Make sure the quiz was shared on this device.','error'); return; }
  try{
    const payload = JSON.parse(decodeURIComponent(Array.prototype.map.call(atob(b64), function(c) {
        return '%' + ('00' + c.charCodeAt(0).toString(16)).slice(-2);
    }).join('')));
    quizData = payload.questions;
    const m = payload.meta||{};
    window._joinMeta = m;
    $('shareModal').classList.add('hidden');
    startQuiz(m.subj||'Shared Quiz', m.chapter||'', m.topic||'', m.diff||'Medium');
    toast('Joined quiz from code!');
  }catch(e){ toast('Invalid quiz data','error'); }
}

// ── DOCUMENT-BASED GENERATION ──
function setupDocUpload(){
  if(window.pdfjsLib) pdfjsLib.GlobalWorkerOptions.workerSrc = 'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.4.120/pdf.worker.min.js';
  const inp = $('docInp');
  if(!inp) return;
  inp.onchange = async e => {
    const file = e.target.files[0];
    if(!file) return;
    $('loadingOv').classList.remove('hidden');
    $('loadingText').textContent = 'Extracting content from document...';
    try {
      const text = await extractText(file);
      docText = text;
      docFileName = file.name;
      $('docFileName').textContent = `📄 ${file.name} (${Math.round(text.length/1024)}KB)`;
      $('docStatus').classList.add('active');
      $('docTopicWrap').style.display = 'block';
      toast('Document loaded successfully!');
    } catch(err) {
      toast('Extraction failed: ' + err.message, 'error');
    } finally {
      $('loadingOv').classList.add('hidden');
    }
  };
}

async function extractText(file){
  if(file.name.endsWith('.txt')){
    return new Promise((res,rej)=>{
      const reader = new FileReader();
      reader.onload = e => res(e.target.result);
      reader.onerror = rej;
      reader.readAsText(file);
    });
  } else if(file.name.endsWith('.pdf')){
    const arrayBuffer = await file.arrayBuffer();
    const pdf = await pdfjsLib.getDocument({data: arrayBuffer}).promise;
    let fullText = '';
    for(let i=1; i<=pdf.numPages; i++){
      const page = await pdf.getPage(i);
      const content = await page.getTextContent();
      const strings = content.items.map(item => item.str);
      fullText += strings.join(' ') + '\n';
    }
    if(!fullText.trim()) throw new Error('No text found in PDF.');
    return fullText;
  }
  throw new Error('Unsupported file format.');
}

window.clearDoc = function(){
  docText = ''; docFileName = '';
  $('docInp').value = '';
  $('docStatus').classList.remove('active');
  $('docTopicWrap').style.display = 'none';
  toast('Document cleared.');
};




