/**
 * The Account page's public profile: the handle row and the credit row,
 * one island, so they are rows of one card (the design system's
 * .vm-setting rows, a hairline between them).
 */

import type { Account } from "../contract/contract.ts";
import CreditSetting from "./CreditSetting.tsx";
import HandleSetting from "./HandleSetting.tsx";

export interface ProfileSettingsProps {
  readonly account: Account;
}

export default function ProfileSettings(props: ProfileSettingsProps) {
  return (
    <>
      <HandleSetting account={props.account} />
      <CreditSetting account={props.account} />
    </>
  );
}
