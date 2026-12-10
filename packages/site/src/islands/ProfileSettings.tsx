/**
 * The Account page's public profile: the handle row and the credit row,
 * one island, so they are rows of one card (the design system's
 * .vm-setting rows, a hairline between them). A work account, which
 * publishes nothing to the gallery, credits no one, so it has the
 * handle alone: the name its shared stories show.
 *
 * Both rows show the one account kept here, which each change answers
 * with: a credit that is the handle (null) follows a changed handle at
 * once, as it does on the server.
 */

import { useState } from "react";
import type { Account } from "../contract/contract.ts";
import CreditSetting from "./CreditSetting.tsx";
import HandleSetting from "./HandleSetting.tsx";

export interface ProfileSettingsProps {
  readonly account: Account;
  readonly work?: boolean;
}

export default function ProfileSettings(props: ProfileSettingsProps) {
  const work = props.work === true;
  const [account, setAccount] = useState(props.account);
  return (
    <>
      <HandleSetting account={account} onAccount={setAccount} work={work} />
      {!work && <CreditSetting account={account} onAccount={setAccount} />}
    </>
  );
}
