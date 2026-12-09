import { describe, expect, it } from "vitest";
import { convertJsxText } from "../src/converter.js";

describe("JSX text converter", () => {
  it("wraps plain JSX text when useTranslation provides t", () => {
    const source = `
      function Profile() {
        const { t } = useTranslation();
        return <p> Your name </p>;
      }
    `;

    const result = convertJsxText("Profile.tsx", source);

    expect(result.code).toContain('<p> {t("Your name")} </p>');
    expect(result.converted.map((entry) => entry.key)).toEqual(["Your name"]);
  });

  it("uses a renamed translation function and decodes JSX entities", () => {
    const source = `
      function Profile() {
        const { t: translate } = useTranslation();
        return <p>Terms &amp; conditions</p>;
      }
    `;

    const result = convertJsxText("Profile.tsx", source);

    expect(result.code).toContain('{translate("Terms & conditions")}');
  });

  it("uses an imported translation function", () => {
    const source = `
      import { t as translate } from "./i18n";
      const Profile = () => <p>Your name</p>;
    `;

    const result = convertJsxText("Profile.tsx", source);

    expect(result.code).toContain('{translate("Your name")}');
  });

  it("does not rewrite JSX without a recognized translation binding", () => {
    const source = "export const view = <p>Your name</p>;";

    const result = convertJsxText("Profile.tsx", source);

    expect(result.code).toBe(source);
    expect(result.converted).toEqual([]);
  });

  it("does not rewrite Trans content or code-like JSX", () => {
    const source = `
      function Profile() {
        const { t } = useTranslation();
        return <><Trans>Welcome</Trans><pre>const x = 1;</pre></>;
      }
    `;

    const result = convertJsxText("Profile.tsx", source);

    expect(result.code).toBe(source);
    expect(result.converted).toEqual([]);
  });
});
