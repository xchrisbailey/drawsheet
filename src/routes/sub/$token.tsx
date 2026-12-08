import { createFileRoute, useRouter } from "@tanstack/react-router";
import { SubInviteResponseView } from "#/features/subs/components/sub-invite-view.tsx";
import { getSubInviteByTokenFn } from "#/features/subs/subs.functions.ts";

export const Route = createFileRoute("/sub/$token")({
  loader: ({ params }) => getSubInviteByTokenFn({ data: { token: params.token } }),
  component: SubInvitePage,
});

function SubInvitePage() {
  const { token } = Route.useParams();
  const view = Route.useLoaderData();
  const router = useRouter();

  return (
    <SubInviteResponseView
      key={token}
      token={token}
      view={view}
      onRefresh={async () => {
        await router.invalidate();
      }}
    />
  );
}
