/** Identity attached to a request by the global AuthGuard. */
export type SessionAccount = {
  id: string;
  kind: 'member' | 'observer' | 'admin';
  departmentCode: string | null;
};
