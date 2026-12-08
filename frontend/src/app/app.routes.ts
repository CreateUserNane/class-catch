import { Routes } from '@angular/router';
import { AuthGuard } from './guards/auth.guard';
import { AnyAuthenticatedGuard } from './guards/auth.guard';

export const routes: Routes = [
  { path: '', loadComponent: () => import('./pages/landing/landing').then((m) => m.LandingPage) },
  { path: 'login', loadComponent: () => import('./pages/login/login').then((m) => m.Login) },
  { path: 'register', loadComponent: () => import('./pages/register/register').then((m) => m.Register) },
  { path: 'calendar', loadComponent: () => import('./pages/calendar/calendar').then((m) => m.CalendarPage), canActivate: [AnyAuthenticatedGuard] },
  { path: 'profile', loadComponent: () => import('./pages/profile/profile').then((m) => m.ProfilePage), canActivate: [AnyAuthenticatedGuard] },
  { path: 'settings', loadComponent: () => import('./pages/settings/settings').then((m) => m.SettingsPage), canActivate: [AnyAuthenticatedGuard] },
  { path: 'system-evaluation/results', loadComponent: () => import('./pages/system-evaluation/evaluation').then((m) => m.Evaluation), canActivate: [AnyAuthenticatedGuard] },
  { path: 'system-evaluation', loadComponent: () => import('./pages/system-evaluation/evaluation').then((m) => m.Evaluation), canActivate: [AnyAuthenticatedGuard] },
  {
    path: 'dashboard/teacher/classes',
    loadComponent: () => import('./pages/teacher-dashboard/teacher-dashboard').then((m) => m.TeacherClasses),
    canActivate: [AuthGuard('teacher')],
  },
  {
    path: 'dashboard/teacher/lessons',
    loadComponent: () => import('./pages/teacher-hub/teacher-hub').then((m) => m.TeacherHub),
    data: { teacherHubPage: 'lessons' },
    canActivate: [AuthGuard('teacher')],
  },
  {
    path: 'dashboard/teacher/review',
    loadComponent: () => import('./pages/teacher-hub/teacher-hub').then((m) => m.TeacherHub),
    data: { teacherHubPage: 'review' },
    canActivate: [AuthGuard('teacher')],
  },
  {
    path: 'dashboard/teacher',
    loadComponent: () => import('./pages/teacher-overview/teacher-overview').then((m) => m.TeacherDashboard),
    canActivate: [AuthGuard('teacher')],
  },
  {
    path: 'dashboard/student/catch-up',
    loadComponent: () => import('./pages/catch-up/catch-up').then((m) => m.CatchUp),
    canActivate: [AuthGuard('student')],
  },
  {
    path: 'dashboard/student/lessons',
    loadComponent: () => import('./pages/student-hub/student-hub').then((m) => m.StudentHub),
    data: { studentHubPage: 'lessons' },
    canActivate: [AuthGuard('student')],
  },
  {
    path: 'dashboard/student/saved',
    loadComponent: () => import('./pages/student-hub/student-hub').then((m) => m.StudentHub),
    data: { studentHubPage: 'saved' },
    canActivate: [AuthGuard('student')],
  },
  {
    path: 'dashboard/student/classes',
    loadComponent: () => import('./pages/student-dashboard/student-dashboard').then((m) => m.StudentClasses),
    canActivate: [AuthGuard('student')],
  },
  {
    path: 'dashboard/student',
    loadComponent: () => import('./pages/student-overview/student-overview').then((m) => m.StudentDashboard),
    canActivate: [AuthGuard('student')],
  },
  {
    path: 'classes/:id',
    loadComponent: () => import('./pages/teacher-class/teacher-class').then((m) => m.TeacherClass),
    canActivate: [AuthGuard('teacher')],
  },
  {
    path: 'student/classes/:id',
    loadComponent: () => import('./pages/student-class/student-class').then((m) => m.StudentClass),
    canActivate: [AuthGuard('student')],
  },
  {
    path: 'lessons/:id',
    loadComponent: () => import('./pages/lesson-page/lesson-page').then((m) => m.LessonPage),
    canActivate: [AnyAuthenticatedGuard],
  },
  { path: '**', redirectTo: '' },
];
