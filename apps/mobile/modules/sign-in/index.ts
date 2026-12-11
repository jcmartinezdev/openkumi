// Waiting on the iPhone itself for a sign-in that a service sends back only to the device its page
// was open on (Google), at a port of the phone's own (apple/SignInModule.swift). src/superpowers.ts
// opens the service's page and hands what comes back to the computer running OpenKumi.
import { requireOptionalNativeModule } from 'expo'

interface Native {
  /** Starts waiting at a port of the phone's own, giving up where it waited before, and gives where: http://127.0.0.1:<port>/. */
  listen(): Promise<string>
  /** Waits for the way back of the sign-in with this `state`, answering the browser with `page` (HTML). The address it came back to, or nothing once given up. */
  wait(state: string, page: string): Promise<string | null | undefined>
  /** Stops waiting. */
  stop(): void
}

// Missing from an app built before: a sign-in with Google is then done on a computer.
export const comingBack = requireOptionalNativeModule<Native>('OpenKumiSignIn')
