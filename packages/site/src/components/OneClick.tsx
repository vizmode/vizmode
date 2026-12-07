/**
 * The clients VizMode is added to in one click, as the design system's
 * list: a row each, its icon saying what kind of app it is (a chat, an
 * editor), the row's words what pressing it does, and an arrow for
 * leaving the page. Rendered on the server: each row is a plain link.
 */

import { ArrowUpRight, CodeXml, MessagesSquare } from "lucide-react";
import { List, ListRow } from "@vizmode/ui/react";
import type { Client } from "../install/clients.ts";

export default function OneClick(props: {
  readonly clients: readonly Client[];
}) {
  return (
    <List label="Add VizMode in one click">
      {props.clients.map((c) =>
        c.link === undefined ? null : (
          <ListRow
            key={c.id}
            href={c.link.href}
            icon={c.id === "claude" ? <MessagesSquare /> : <CodeXml />}
            label={c.link.label}
            hint={c.note}
            end={<ArrowUpRight aria-hidden />}
          />
        ),
      )}
    </List>
  );
}
