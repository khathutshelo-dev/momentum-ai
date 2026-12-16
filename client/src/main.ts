import { bootstrapApplication } from '@angular/platform-browser';
import { provideHttpClient, withInterceptors } from '@angular/common/http';
import { Component, Injectable, OnInit } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { catchError, of } from 'rxjs';

interface Task {
  id: number; note_id: number; description: string; owner: string | null;
  due_date: string | null; priority: string; status: 'open'|'in_progress'|'done';
  note_title?: string; source_quote?: string;
}
interface Note {
  id: number; title: string; content: string; summary: string; category: string;
  key_points: string[]; decisions: string[]; gaps: Gap[]; created_at: string;
}
interface Gap { type: string; title: string; detail: string; sourceQuote: string; }
interface Analysis {
  title: string; category: string; summary: string; keyPoints: string[];
  decisions: string[]; tasks: {description:string;owner:string|null;dueDate:string|null;priority:string;sourceQuote:string}[];
  gaps: Gap[];
}

@Injectable({providedIn:'root'})
class ApiService {
  constructor(private http: HttpClient) {}
  me() { return this.http.get<{authenticated:boolean}>('/api/auth/me'); }
  login(password:string) { return this.http.post('/api/auth/login',{password}); }
  logout() { return this.http.post('/api/auth/logout',{}); }
  dashboard() { return this.http.get<any>('/api/dashboard'); }
  notes() { return this.http.get<Note[]>('/api/notes'); }
  analyse(content:string) { return this.http.post<Analysis>('/api/ai/analyse',{content}); }
  saveNote(content:string,analysis:Analysis) { return this.http.post<Note>('/api/notes',{content,analysis}); }
  tasks() { return this.http.get<Task[]>('/api/tasks'); }
  updateTask(id:number,status:string) { return this.http.patch<Task>(`/api/tasks/${id}`,{status}); }
  deleteNote(id:number) { return this.http.delete(`/api/notes/${id}`); }
  ask(question:string) { return this.http.post<{answer:string}>('/api/ai/ask',{question}); }
}

@Component({
  selector:'app-root',
  standalone:true,
  imports:[CommonModule,FormsModule],
  template:`
  <div class="app-shell">
    <aside class="sidebar" *ngIf="authenticated">
      <div class="brand"><div class="brand-mark">M</div><div><strong>momentum<span>.</span></strong><small>YOUR PERSONAL INTELLIGENCE</small></div></div>
      <div class="workspace-label">WORKSPACE</div>
      <button class="nav-item" [class.active]="view==='overview'" (click)="setView('overview')"><span>◫</span> Overview</button>
      <button class="nav-item" [class.active]="view==='notes'" (click)="setView('notes')"><span>▤</span> My notes <em>{{notes.length}}</em></button>
      <button class="nav-item" [class.active]="view==='tasks'" (click)="setView('tasks')"><span>✓</span> Action centre <em>{{outstanding}}</em></button>
      <button class="nav-item" [class.active]="view==='assistant'" (click)="setView('assistant')"><span>✳</span> Ask your notes</button>
      <div class="sidebar-bottom">
        <div class="secure-card"><div class="secure-icon">✦</div><strong>Your thinking space</strong><p>Your notes stay in your private database. AI only processes content when you ask it to.</p></div>
        <button class="nav-item logout" (click)="signOut()">↗ Sign out</button>
        <div class="user-row"><div class="avatar">M</div><div><strong>My workspace</strong><small>Private account</small></div><span class="online-dot"></span></div>
      </div>
    </aside>

    <main class="main-area" [class.full]="!authenticated">
      <header class="topbar" *ngIf="authenticated">
        <div class="crumb">Workspace <span>/</span> {{pageTitle}}</div>
        <div class="top-actions"><span class="status-pill"><i></i> Workspace ready</span><button class="icon-button" title="Refresh" (click)="refresh()">↻</button><div class="avatar small">M</div></div>
      </header>

      <section class="login-screen" *ngIf="!authenticated && !checking">
        <div class="login-card">
          <div class="brand centered"><div class="brand-mark">M</div><div><strong>momentum<span>.</span></strong><small>YOUR PERSONAL INTELLIGENCE</small></div></div>
          <div class="eyebrow">A CLEARER WAY FORWARD</div>
          <h1>Your mind has enough<br><span>to think about.</span></h1>
          <p class="muted">Sign in to your private workspace and turn scattered thoughts into meaningful progress.</p>
          <form (ngSubmit)="signIn()"><label>Workspace password</label><input type="password" [(ngModel)]="password" name="password" placeholder="Enter your app password" required><button class="primary full-width" [disabled]="busy">{{busy?'Signing in…':'Enter workspace →'}}</button></form>
          <p class="error-text" *ngIf="error">{{error}}</p>
          <div class="login-foot">PRIVATE BY DESIGN <span>·</span> POWERED BY AI</div>
        </div>
      </section>
      <section class="loading-screen" *ngIf="checking"><div class="brand-mark pulse">M</div><p>Preparing your workspace…</p></section>

      <div class="content" *ngIf="authenticated">
        <div class="page-heading" *ngIf="view==='overview'">
          <div><div class="eyebrow">YOUR PERSONAL INTELLIGENCE</div><h1>Make room for <span>what matters.</span></h1><p class="muted">A little more clarity. A little more momentum.</p></div>
          <button class="primary" (click)="startNewNote()">＋ Organise a note</button>
        </div>

        <div class="stats-grid" *ngIf="view==='overview'">
          <div class="stat-card"><div class="stat-top"><span>NOTES CAPTURED</span><span class="stat-icon violet">▤</span></div><strong>{{stats.notes||0}}</strong><small>Your knowledge, collected</small></div>
          <div class="stat-card"><div class="stat-top"><span>OPEN ACTIONS</span><span class="stat-icon blue">↗</span></div><strong>{{stats.outstanding||0}}</strong><small>Things moving forward</small></div>
          <div class="stat-card"><div class="stat-top"><span>COMPLETED</span><span class="stat-icon green">✓</span></div><strong>{{stats.completed||0}}</strong><small>Progress worth recognising</small></div>
          <div class="stat-card"><div class="stat-top"><span>OVERDUE</span><span class="stat-icon amber">◷</span></div><strong>{{stats.overdue||0}}</strong><small>May need your attention</small></div>
        </div>

        <div class="dashboard-grid" *ngIf="view==='overview'">
          <section class="panel capture-panel">
            <div class="panel-heading"><div><div class="eyebrow">CAPTURE & CLARIFY</div><h2>Get it out of your head.</h2></div><span class="sparkle">✳</span></div>
            <p class="muted">Paste a meeting transcript, a rough thought, or a list of things you need to remember. Momentum will find the signal.</p>
            <textarea [(ngModel)]="noteContent" placeholder="Paste your messy notes here…&#10;&#10;Example: We need to finish the website by Friday. Sam said he would check the API, but I need to confirm that. The client wants an update next week…"></textarea>
            <div class="capture-footer"><span>{{noteContent.length}} / 12,000 characters</span><button class="primary" (click)="analyse()" [disabled]="busy || noteContent.trim().length<20">{{busy?'Thinking…':'✳ Organise with AI'}}</button></div>
            <p class="error-text" *ngIf="error">{{error}}</p>
          </section>
          <section class="panel focus-panel">
            <div class="panel-heading"><div><div class="eyebrow">YOUR NEXT MOVES</div><h2>Keep the important close.</h2></div><button class="text-button" (click)="setView('tasks')">View all →</button></div>
            <div *ngIf="dashboardTasks.length; else noTasks">
              <div class="task-row" *ngFor="let task of dashboardTasks"><button class="check-button" [class.checked]="task.status==='done'" (click)="toggleTask(task)">{{task.status==='done'?'✓':''}}</button><div class="task-copy"><strong [class.done-text]="task.status==='done'">{{task.description}}</strong><small>{{task.owner||'No owner assigned'}} <span>·</span> {{task.note_title||'Saved note'}}</small></div><span class="priority" [class]="task.priority">{{task.priority}}</span></div>
            </div>
            <ng-template #noTasks><div class="empty-state"><div class="empty-icon">✳</div><strong>Your next moves will appear here.</strong><p>Organise a note to discover actionable tasks.</p></div></ng-template>
          </section>
          <section class="panel recent-panel">
            <div class="panel-heading"><div><div class="eyebrow">RECENTLY CAPTURED</div><h2>Your thinking, in one place.</h2></div><button class="text-button" (click)="setView('notes')">All notes →</button></div>
            <div class="note-list" *ngIf="recentNotes.length; else noNotes">
              <button class="note-item" *ngFor="let note of recentNotes" (click)="openNote(note)"><div class="note-symbol">▤</div><div class="note-copy"><strong>{{note.title}}</strong><p>{{note.summary}}</p><small>{{note.category}} <span>·</span> {{note.created_at|date:'mediumDate'}}</small></div><span class="arrow">↗</span></button>
            </div>
            <ng-template #noNotes><div class="empty-state compact"><strong>No notes yet.</strong><p>Start with the thoughts taking up space.</p></div></ng-template>
          </section>
          <section class="quote-card"><div class="quote-mark">“</div><p>Clarity is not having everything figured out.<br>It's knowing what deserves your attention next.</p><small>THE MOMENTUM PRINCIPLE</small><div class="quote-orb"></div></section>
        </div>

        <section *ngIf="view==='notes'" class="panel full-panel">
          <div class="panel-heading"><div><div class="eyebrow">YOUR KNOWLEDGE BASE</div><h2>Notes that move things forward.</h2><p class="muted">Your original notes, summaries, decisions and open questions.</p></div><button class="primary" (click)="setView('overview')">＋ New note</button></div>
          <div class="note-list large" *ngIf="notes.length; else noNotesPage">
            <div class="note-item static" *ngFor="let note of notes"><div class="note-symbol">▤</div><div class="note-copy"><strong>{{note.title}}</strong><p>{{note.summary}}</p><small>{{note.category}} <span>·</span> {{note.created_at|date:'mediumDate'}}</small></div><button class="icon-button danger" (click)="deleteNote(note.id)">×</button></div>
          </div>
          <ng-template #noNotesPage><div class="empty-state"><strong>Your knowledge base starts with one note.</strong><p>Go to Overview and paste something you want to organise.</p><button class="primary" (click)="setView('overview')">Create your first note</button></div></ng-template>
        </section>

        <section *ngIf="view==='tasks'" class="panel full-panel">
          <div class="panel-heading"><div><div class="eyebrow">TURN INTENTION INTO ACTION</div><h2>Your action centre.</h2><p class="muted">Tasks extracted from your saved notes. Update their status as work progresses.</p></div></div>
          <div class="filter-row"><button *ngFor="let f of filters" [class.selected]="taskFilter===f.value" (click)="taskFilter=f.value">{{f.label}}</button></div>
          <div class="task-row roomy" *ngFor="let task of filteredTasks"><button class="check-button" [class.checked]="task.status==='done'" (click)="toggleTask(task)">{{task.status==='done'?'✓':''}}</button><div class="task-copy"><strong [class.done-text]="task.status==='done'">{{task.description}}</strong><small>{{task.owner||'Owner not specified'}} <span>·</span> {{task.note_title||'Note'}} <span>·</span> {{task.due_date?(task.due_date|date:'mediumDate'):'No confirmed deadline'}}</small><small class="source" *ngIf="task.source_quote">“{{task.source_quote}}”</small></div><select [ngModel]="task.status" (ngModelChange)="setTaskStatus(task,$event)"><option value="open">Open</option><option value="in_progress">In progress</option><option value="done">Done</option></select><span class="priority" [class]="task.priority">{{task.priority}}</span></div>
          <div class="empty-state" *ngIf="!filteredTasks.length"><strong>Nothing in this view.</strong><p>Tasks appear here after you save an organised note.</p></div>
        </section>

        <section *ngIf="view==='assistant'" class="panel assistant-panel">
          <div class="assistant-intro"><div class="assistant-orb">✳</div><div class="eyebrow">YOUR PERSONAL KNOWLEDGE ASSISTANT</div><h2>Ask what you've already captured.</h2><p class="muted">Ask a question about your saved notes and tasks. Momentum will answer from your information, not make things up.</p></div>
          <div class="chat-box">
            <div class="chat-message assistant"><span>✳</span><p>{{chatAnswer||'Try asking: “What decisions did we make about the project?” or “Which tasks still have no owner?”'}}</p></div>
            <div class="chat-message user" *ngIf="lastQuestion"><span>You</span><p>{{lastQuestion}}</p></div>
            <div class="chat-message assistant" *ngIf="chatAnswer"><span>✳</span><p>{{chatAnswer}}</p></div>
            <div class="suggestions"><button (click)="askPreset('Which tasks still have no confirmed owner?')">Tasks without owners</button><button (click)="askPreset('What decisions have been recorded?')">Recorded decisions</button><button (click)="askPreset('What issues are still unresolved?')">Unresolved issues</button></div>
            <form class="ask-form" (ngSubmit)="ask()"><input [(ngModel)]="question" name="question" placeholder="Ask something about your notes…" required><button class="primary" [disabled]="busy||!question.trim()">Ask <span>→</span></button></form>
          </div>
          <p class="error-text" *ngIf="error">{{error}}</p>
        </section>

        <section *ngIf="analysis" class="review-overlay">
          <div class="review-modal">
            <div class="review-head"><div><div class="eyebrow">AI ANALYSIS COMPLETE</div><h2>Here's what I found.</h2><p class="muted">Review the interpretation before saving it. AI can make mistakes.</p></div><button class="icon-button" (click)="analysis=null">×</button></div>
            <div class="review-summary"><span class="summary-label">THE SHORT VERSION</span><p>{{analysis.summary}}</p><span class="category-tag">{{analysis.category}}</span></div>
            <div class="review-columns">
              <div><h3>Key points <span>{{analysis.keyPoints.length}}</span></h3><ul><li *ngFor="let item of analysis.keyPoints">{{item}}</li></ul></div>
              <div><h3>Decisions <span>{{analysis.decisions.length}}</span></h3><ul><li *ngFor="let item of analysis.decisions">{{item}}</li></ul><p class="muted small-copy" *ngIf="!analysis.decisions.length">No explicit decisions found.</p></div>
            </div>
            <div class="gap-section" *ngIf="analysis.gaps.length"><h3>Intelligence gaps <span class="gap-count">{{analysis.gaps.length}} need attention</span></h3><div class="gap-item" *ngFor="let gap of analysis.gaps"><span class="gap-dot">!</span><div><strong>{{gap.title}}</strong><p>{{gap.detail}}</p><small *ngIf="gap.sourceQuote">“{{gap.sourceQuote}}”</small></div></div></div>
            <div class="task-preview"><h3>Action items <span>{{analysis.tasks.length}}</span></h3><div class="preview-task" *ngFor="let task of analysis.tasks"><span class="preview-check">○</span><div><strong>{{task.description}}</strong><small>{{task.owner||'Owner not specified'}} · {{task.dueDate||'No confirmed date'}} · {{task.priority}} priority</small></div></div><p class="muted small-copy" *ngIf="!analysis.tasks.length">No clear action items found.</p></div>
            <div class="review-actions"><button class="secondary" (click)="analysis=null">Discard</button><button class="primary" (click)="saveAnalysis()" [disabled]="busy">{{busy?'Saving…':'Save note & actions →'}}</button></div>
          </div>
        </section>
      </div>
      <footer class="app-footer" *ngIf="authenticated"><span>MOMENTUM AI</span><span>Make sense. Move forward.</span><span>YOUR PRIVATE WORKSPACE</span></footer>
    </main>
  </div>
  `,
  styles:[]
})
class AppComponent implements OnInit {
  authenticated=false; checking=true; busy=false; password=''; error='';
  view='overview'; noteContent=''; analysis:Analysis|null=null;
  notes:Note[]=[]; tasks:Task[]=[]; recentNotes:Note[]=[]; dashboardTasks:Task[]=[];
  stats:any={}; question=''; lastQuestion=''; chatAnswer='';
  taskFilter='all';
  filters=[{label:'All',value:'all'},{label:'Open',value:'open'},{label:'In progress',value:'in_progress'},{label:'Completed',value:'done'}];
  constructor(private api:ApiService) {}
  get pageTitle(){return ({overview:'Overview',notes:'My notes',tasks:'Action centre',assistant:'Ask your notes'} as any)[this.view]||'Overview';}
  get outstanding(){return Number(this.stats.outstanding||0);}
  get filteredTasks(){return this.taskFilter==='all'?this.tasks:this.tasks.filter(t=>t.status===this.taskFilter);}
  ngOnInit(){this.api.me().subscribe({next:()=>{this.authenticated=true;this.checking=false;this.refresh();},error:()=>{this.checking=false;}});}
  setView(v:string){this.view=v;this.error='';if(v==='notes')this.loadNotes();if(v==='tasks')this.loadTasks();}
  signIn(){this.busy=true;this.error='';this.api.login(this.password).subscribe({next:()=>{this.authenticated=true;this.busy=false;this.password='';this.refresh();},error:e=>{this.busy=false;this.error=this.message(e);}});}
  signOut(){this.api.logout().subscribe(()=>{this.authenticated=false;this.view='overview';});}
  refresh(){this.api.dashboard().subscribe({next:d=>{this.stats=d.stats;this.recentNotes=d.recentNotes;this.dashboardTasks=d.tasks;},error:e=>this.error=this.message(e)});this.loadNotes();this.loadTasks();}
  loadNotes(){this.api.notes().subscribe({next:n=>this.notes=n,error:e=>this.error=this.message(e)});}
  loadTasks(){this.api.tasks().subscribe({next:t=>this.tasks=t,error:e=>this.error=this.message(e)});}
  startNewNote(){this.noteContent='';this.analysis=null;this.setView('overview');setTimeout(()=>document.querySelector('textarea')?.scrollIntoView({behavior:'smooth',block:'center'}),50);}
  analyse(){this.busy=true;this.error='';this.api.analyse(this.noteContent).subscribe({next:a=>{this.analysis=a;this.busy=false;},error:e=>{this.busy=false;this.error=this.message(e);}});}
  saveAnalysis(){if(!this.analysis)return;this.busy=true;this.api.saveNote(this.noteContent,this.analysis).subscribe({next:()=>{this.busy=false;this.analysis=null;this.noteContent='';this.refresh();this.view='overview';},error:e=>{this.busy=false;this.error=this.message(e);}});}
  toggleTask(task:Task){this.setTaskStatus(task,task.status==='done'?'open':'done');}
  setTaskStatus(task:Task,status:string){this.api.updateTask(task.id,status).subscribe({next:updated=>{this.tasks=this.tasks.map(t=>t.id===updated.id?{...t,...updated}:t);this.dashboardTasks=this.dashboardTasks.map(t=>t.id===updated.id?{...t,...updated}:t);this.refreshStats();},error:e=>this.error=this.message(e)});}
  refreshStats(){this.stats={...this.stats,completed:this.tasks.filter(t=>t.status==='done').length,outstanding:this.tasks.filter(t=>t.status!=='done').length};}
  deleteNote(id:number){if(!confirm('Delete this note and its extracted tasks?'))return;this.api.deleteNote(id).subscribe({next:()=>this.refresh(),error:e=>this.error=this.message(e)});}
  openNote(note:Note){this.setView('notes');}
  askPreset(q:string){this.question=q;this.ask();}
  ask(){if(!this.question.trim())return;this.busy=true;this.error='';this.lastQuestion=this.question;this.chatAnswer='';const q=this.question;this.question='';this.api.ask(q).subscribe({next:r=>{this.chatAnswer=r.answer;this.busy=false;},error:e=>{this.busy=false;this.error=this.message(e);}});}
  message(e:HttpErrorResponse){return e?.error?.error||'Something went wrong. Please try again.';}
}

bootstrapApplication(AppComponent,{providers:[provideHttpClient()]}).catch(err=>console.error(err));
