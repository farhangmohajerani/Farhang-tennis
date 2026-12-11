import type { ReactNode } from 'react';
import { useRoute } from './lib/router';
import { Toasts } from './components/ui';
import { CoachSessionPage } from './screens/SessionScreens';
import { Layout } from './components/Layout';
import { Dashboard } from './pages/Dashboard';
import { Library } from './pages/Library';
import { DrillDetail } from './pages/DrillDetail';
import { Planner } from './pages/Planner';
import { SessionExec } from './pages/SessionExec';
import { ParentView } from './pages/ParentView';
import { Progress } from './pages/Progress';
import { Admin } from './pages/Admin';
import { Compete } from './pages/Compete';
import { MatchPage } from './pages/MatchPage';
import { MatchSetup } from './pages/MatchSetup';
import { TournamentDetail } from './pages/TournamentDetail';
import { ProfilePage } from './pages/Profile';
import { FamilyPage, JoinPage } from './screens/FamilyScreens';
import { SettingsPage } from './screens/SettingsScreens';
import { AllSet, CoachSetup } from './screens/Welcome';
import { CoachesPage, CoachingPage, CoachInvitePage } from './pages/Coaches';
import { CoachPlannerPage, CoachProgressPage, PlanSessionPage, ProgressPage } from './screens/PlanScreens';
import { useStore } from './lib/store';
import { getSocial } from './lib/social';

export function App() {
  const { name, param } = useRoute();
  const { adapter } = useStore();
  const social = adapter.social ? getSocial() : null;
  const coach = social?.me.kind === 'coach';
  // Full screens (no app bars) still show the short messages at the bottom.
  let full: ReactNode = null;
  // Right after sign-up: full screens, without the app's bars.
  if (name === 'welcome') full = <AllSet />;
  else if (name === 'coach-setup') full = <CoachSetup step={param} key={param} />;
  // The family screens are full screens with their own bars (design rows "Invite" to "Notifications").
  else if (name === 'family') full = <FamilyPage param={param} />;
  else if (name === 'join') full = <JoinPage token={param} key={param} />;
  else if (name === 'settings') full = <SettingsPage param={param} />;
  // The coach screens too (design rows "Coaches" and "Coach side").
  else if (name === 'coaches') full = <CoachesPage param={param} />;
  else if (name === 'coaching') full = <CoachingPage param={param} />;
  else if (name === 'cinvite') full = <CoachInvitePage token={param} key={param} />;
  // A coach's planner, one session's plan and a player's progress (design: CoachPlanner, PlanSession).
  else if (coach && name === 'planner') full = <CoachPlannerPage planId={param} key={param} />;
  else if (coach && name === 'plansession') full = <PlanSessionPage param={param} key={param} />;
  else if (coach && name === 'progress') full = <CoachProgressPage />;
  // Running or logging one session (no design screen: built from the PlanSession pieces).
  else if (coach && name === 'session') full = <CoachSessionPage sessionId={param} key={param} />;
  if (full)
    return (
      <>
        {full}
        <Toasts />
      </>
    );
  let page;
  switch (name) {
    case 'library':
      page = <Library />;
      break;
    case 'drill':
      page = <DrillDetail id={param} key={param} />;
      break;
    case 'planner':
      page = <Planner planId={param} />;
      break;
    case 'session':
      page = <SessionExec sessionId={param} key={param} />;
      break;
    case 'parent':
      page = <ParentView />;
      break;
    case 'progress':
      page = social ? <ProgressPage self={social.me.kind === 'family' && social.me.holder === 'player'} /> : <Progress />;
      break;
    case 'progressall':
      page = <Progress />;
      break;
    case 'admin':
      page = <Admin />;
      break;
    case 'matches':
    case 'tournaments':
      page = <Compete tab={name} />;
      break;
    case 'newmatch':
      page = <MatchSetup tournamentId={param} key={param} />;
      break;
    case 'match':
      page = <MatchPage id={param} key={param} />;
      break;
    case 'tournament':
      page = <TournamentDetail id={param} key={param} />;
      break;
    case 'profile':
      page = <ProfilePage welcome={param === 'welcome'} key={param} />;
      break;
    default:
      page = <Dashboard />;
  }
  return <Layout route={name}>{page}</Layout>;
}
