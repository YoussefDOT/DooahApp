// The pre-app flow (install → sign-in → profile → welcome). Lives in its own chunk together with Motion, so a
// returning, signed-in user never downloads or parses any of it.
import { AnimatePresence, MotionConfig } from 'motion/react';
import { useRef } from 'react';
import { InstallScreen, ProfileScreen, SignInScreen, WelcomeScreen } from './Onboarding';

export type FlowStage = 'install' | 'signin' | 'profile' | 'welcome' | 'app';

export default function OnboardingFlow({ stage, onSkipInstall, onProfile, onWelcome, onGone }: { stage: FlowStage; onSkipInstall: () => void; onProfile: () => void; onWelcome: () => void; onGone: () => void }) {
  const cur = useRef(stage);
  cur.current = stage;
  return (
    <MotionConfig reducedMotion="user">
      {/* the last screen plays its exit, then the app itself mounts */}
      <AnimatePresence mode="wait" onExitComplete={() => cur.current === 'app' && onGone()}>
        {stage === 'install' && <InstallScreen key="install" onSkip={onSkipInstall} />}
        {stage === 'signin' && <SignInScreen key="signin" />}
        {stage === 'profile' && <ProfileScreen key="profile" onDone={onProfile} />}
        {stage === 'welcome' && <WelcomeScreen key="welcome" onDone={onWelcome} />}
      </AnimatePresence>
    </MotionConfig>
  );
}
