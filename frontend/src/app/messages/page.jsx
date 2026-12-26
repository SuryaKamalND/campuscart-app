import Messages from '@/components/Messages';
import { requireMe, serverApi } from '@/lib/serverApi';

export const metadata = { title: 'Messages' };

export default async function MessagesPage({ searchParams }) {
  const me = await requireMe();
  const { c } = await searchParams;
  return <Messages me={me} initial={await serverApi('/conversations')} selected={c} />;
}
