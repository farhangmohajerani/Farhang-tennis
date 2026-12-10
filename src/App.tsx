import { useRoute } from './lib/router';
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

export function App() {
  const { name, param } = useRoute();
  // Right after sign-up: full screens, without the app's bars.
  if (name === 'welcome') return <AllSet />;
  if (name === 'coach-setup') return <CoachSetup step={param} key={param} />;
  // The family screens are full screens with their own bars (design rows "Invite" to "Notifications").
  if (name === 'family') return <FamilyPage param={param} />;
  if (name === 'join') return <JoinPage token={param} key={param} />;
  if (name === 'settings') return <SettingsPage param={param} />;
  // The coach screens too (design rows "Coaches" and "Coach side").
  if (name === 'coaches') return <CoachesPage param={param} />;
  if (name === 'coaching') return <CoachingPage param={param} />;
  if (name === 'cinvite') return <CoachInvitePage token={param} key={param} />;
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
