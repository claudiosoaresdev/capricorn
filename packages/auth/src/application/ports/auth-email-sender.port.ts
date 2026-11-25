export interface AuthEmailSender {
  sendEmailVerification(
    to: string,
    data: { name: string; token: string },
  ): Promise<void>
  sendPasswordReset(
    to: string,
    data: { name: string; token: string },
  ): Promise<void>
  sendPasswordChanged(to: string, data: { name: string }): Promise<void>
  sendAccountAlreadyExists(to: string, data: { name: string }): Promise<void>
  sendInvite(
    to: string,
    data: {
      inviterName: string
      companyName: string
      role: 'admin' | 'member'
      token: string
    },
  ): Promise<void>
  sendDevicePaired(
    to: string,
    data: { name: string; deviceName: string },
  ): Promise<void>
}
