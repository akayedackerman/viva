import { Component, type ReactNode } from "react";
import { useText } from "../i18n";
import { Buddy } from "./Buddy";

/** If one page fails, the rest of the app stays, and the learner gets a way on. */
export class Broken extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  render() {
    return this.state.failed ? <Sorry /> : this.props.children;
  }
}

function Sorry() {
  const { t } = useText();
  return (
    <section className="empty stack" role="alert">
      <Buddy mood="sorry" size={130} />
      <h1>{t("pageFailed")}</h1>
      <p>{t("pageFailedNote")}</p>
      <div className="row"><button className="cta" onClick={() => location.reload()}>{t("loadAgain")}</button><a className="link" href="#/">{t("navHome")}</a></div>
    </section>
  );
}
