import { createFileRoute, redirect, useRouter } from "@tanstack/react-router";
import { PlayerAccountHome } from "#/features/community/components/player-account-home.tsx";
import {
  activatePlayerProfileFn,
  addOrganizerRoleFn,
  getSessionAccountFn,
  signOutAccountFn,
} from "#/features/auth/auth.functions.ts";

export const Route = createFileRoute("/play")({
  beforeLoad: async () => {
    const account = await getSessionAccountFn();
    if (!account) {
      redirect({ href: "/sign-in?redirect=%2Fplay", throw: true });
      throw new Error("Redirect to sign-in");
    }
    return { account };
  },
  component: PlayAccountPage,
});

function PlayAccountPage() {
  const { account } = Route.useRouteContext();
  const router = useRouter();

  return (
    <PlayerAccountHome
      account={account}
      actions={{
        activatePlayer: async (input) => activatePlayerProfileFn({ data: input }),
        addOrganizerRole: async () => addOrganizerRoleFn(),
        signOut: async () => {
          await signOutAccountFn();
          router.options.context.queryClient.clear();
          await router.invalidate();
          await router.navigate({ to: "/sign-in" });
        },
      }}
      onAccountUpdated={async () => {
        await router.invalidate();
      }}
    />
  );
}
