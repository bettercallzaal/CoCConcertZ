import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import JSZip from "jszip";

const { getCookieAuth } = vi.hoisted(() => ({ getCookieAuth: vi.fn() }));

vi.mock("@/lib/api-auth", () => ({ getCookieAuth }));

import { POST } from "../route";

// The smallest set of parts that makes a Word document.
async function docx(paragraphs: string[]): Promise<ArrayBuffer> {
  const zip = new JSZip();
  zip.file(
    "[Content_Types].xml",
    `<?xml version="1.0" encoding="UTF-8"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>`,
  );
  zip.file(
    "_rels/.rels",
    `<?xml version="1.0" encoding="UTF-8"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>`,
  );
  const body = paragraphs.map((p) => `<w:p><w:r><w:t>${p}</w:t></w:r></w:p>`).join("");
  zip.file(
    "word/document.xml",
    `<?xml version="1.0" encoding="UTF-8"?><w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>${body}</w:body></w:document>`,
  );
  return zip.generateAsync({ type: "arraybuffer", compression: "DEFLATE" });
}

const upload = (files: File[]) => {
  const form = new FormData();
  for (const file of files) form.append("files", file);
  return new NextRequest("https://cocconcertz.com/api/content/parse-transcript", {
    method: "POST",
    body: form,
  });
};

describe("POST /api/content/parse-transcript", () => {
  beforeEach(() => {
    getCookieAuth.mockReturnValue({ role: "admin", artistSlug: null });
  });

  it("reads the text of an uploaded .docx", async () => {
    const file = new File(
      [await docx(["Welcome to the show.", "First up is Stilo World."])],
      "cocconcertz4-seg1-intro.docx",
    );
    const res = await POST(upload([file]));
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({
      segments: [
        {
          filename: "cocconcertz4-seg1-intro.docx",
          segmentId: "seg1",
          segmentLabel: "Intro",
          text: "Welcome to the show.\n\nFirst up is Stilo World.",
        },
      ],
    });
  });
});
