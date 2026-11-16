import { Routes } from '@angular/router';
import { Login } from './pages/login/login';
import { Register } from './pages/register/register';
import { TeacherDashboard } from './pages/teacher-overview/teacher-overview';
import { TeacherClasses } from './pages/teacher-dashboard/teacher-dashboard';
import { StudentDashboard } from './pages/student-overview/student-overview';
import { StudentClasses } from './pages/student-dashboard/student-dashboard';
import { TeacherClass } from './pages/teacher-class/teacher-class';
import { StudentClass } from './pages/student-class/student-class';
import { LessonPage } from './pages/lesson-page/lesson-page';
import { StudentHub } from './pages/student-hub/student-hub';
import { TeacherHub } from './pages/teacher-hub/teacher-hub';
import { AuthGuard } from './guards/auth.guard';
import { AnyAuthenticatedGuard } from './guards/auth.guard';
import { LandingPage } from './pages/landing/landing';
import { CatchUp } from './pages/catch-up/catch-up';
import { Evaluation } from './pages/system-evaluation/evaluation';

export const routes: Routes = [
  { path: '', component: LandingPage },
  { path: 'login', component: Login },
  { path: 'register', component: Register },
  { path: 'system-evaluation/results', component: Evaluation, canActivate: [AnyAuthenticatedGuard] },
  { path: 'system-evaluation', component: Evaluation, canActivate: [AnyAuthenticatedGuard] },
  {
    path: 'dashboard/teacher/classes',
    component: TeacherClasses,
    canActivate: [AuthGuard('teacher')],
  },
  {
    path: 'dashboard/teacher/lessons',
    component: TeacherHub,
    data: { teacherHubPage: 'lessons' },
    canActivate: [AuthGuard('teacher')],
  },
  {
    path: 'dashboard/teacher/review',
    component: TeacherHub,
    data: { teacherHubPage: 'review' },
    canActivate: [AuthGuard('teacher')],
  },
  {
    path: 'dashboard/teacher',
    component: TeacherDashboard,
    canActivate: [AuthGuard('teacher')],
  },
  {
    path: 'dashboard/student/catch-up',
    component: CatchUp,
    canActivate: [AuthGuard('student')],
  },
  {
    path: 'dashboard/student/lessons',
    component: StudentHub,
    data: { studentHubPage: 'lessons' },
    canActivate: [AuthGuard('student')],
  },
  {
    path: 'dashboard/student/saved',
    component: StudentHub,
    data: { studentHubPage: 'saved' },
    canActivate: [AuthGuard('student')],
  },
  {
    path: 'dashboard/student/classes',
    component: StudentClasses,
    canActivate: [AuthGuard('student')],
  },
  {
    path: 'dashboard/student',
    component: StudentDashboard,
    canActivate: [AuthGuard('student')],
  },
  {
    path: 'classes/:id',
    component: TeacherClass,
    canActivate: [AuthGuard('teacher')],
  },
  {
    path: 'student/classes/:id',
    component: StudentClass,
    canActivate: [AuthGuard('student')],
  },
  {
    path: 'lessons/:id',
    component: LessonPage,
    canActivate: [AnyAuthenticatedGuard],
  },
];
