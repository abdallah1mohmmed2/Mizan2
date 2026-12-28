import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  PRINT_ARCHIVE_MAX_ITEMS,
  createArchivedPrintDoc,
  filterArchivedPrintDocs,
  markDocReprinted,
  removeArchivedPrintDoc,
} from "../src/lib/print-archive";

describe("Printable documents archive (Rx, Lab, Partial Delivery, KOT)", () => {
  it("creates Rx, Lab, Partial Delivery, and price-free KOT records with auto ref numbers", () => {
    let list = createArchivedPrintDoc(
      {
        kind: "rx",
        subjectName: "خالد محمد",
        date: "2026-12-27",
        companyName: "عيادة النور",
        payload: {
          kind: "rx",
          data: {
            patientName: "خالد محمد",
            doctorName: "د. سامي",
            notes: "راحة تامة",
            items: [{ drug: "أموكسيسيلين 500mg", dose: "كل 8 ساعات" }],
          },
        },
      },
      [],
    ).docs;

    list = createArchivedPrintDoc(
      {
        kind: "lab",
        subjectName: "أحمد علي",
        date: "2026-12-27",
        companyName: "مختبر الدقة",
        payload: {
          kind: "lab",
          data: {
            patientName: "أحمد علي",
            phone: "777000111",
            doctorName: "د. منى",
            tests: [{ name: "CBC", result: "طبيعي", refRange: "4.5-11", flag: "طبيعي" }],
          },
        },
      },
      list,
    ).docs;

    list = createArchivedPrintDoc(
      {
        kind: "partial_delivery",
        subjectName: "مؤسسة البناء الحديث",
        date: "2026-12-27",
        companyName: "مخازن الإعمار",
        payload: {
          kind: "partial_delivery",
          data: {
            orderId: "PD-10",
            customerName: "مؤسسة البناء الحديث",
            material: "إسمنت بورتلاند",
            unit: "كيس",
            totalQtyPaid: 200,
            deliveredQty: 80,
            remainingQty: 120,
            completionPct: 40,
            batchQty: 50,
            plateNo: "صنعاء 1234",
          },
        },
      },
      list,
    ).docs;

    list = createArchivedPrintDoc(
      {
        kind: "kot",
        refNo: "KOT-JV-99",
        dedupeKey: "KOT-JV-99",
        subjectName: "صالة · طاولة 4",
        date: "2026-12-27",
        companyName: "مطعم الواحة",
        payload: {
          kind: "kot",
          data: {
            ticketNo: "KOT-JV-99",
            date: "2026-12-27",
            timestamp: "20:15",
            channelAndRef: "صالة · طاولة 4",
            note: "بدون شطة",
            items: [{ name: "مندي لحم", unit: "نفر", quantity: 2 }],
          },
        },
      },
      list,
    ).docs;

    assert.equal(list.length, 4);
    assert.equal(list.find((d) => d.kind === "rx")?.refNo, "RX-0001");
    assert.equal(list.find((d) => d.kind === "lab")?.refNo, "LAB-0001");
    assert.equal(list.find((d) => d.kind === "partial_delivery")?.refNo, "DLV-0001");
    const kotDoc = list.find((d) => d.kind === "kot");
    assert.equal(kotDoc?.refNo, "KOT-JV-99");
    assert.equal("total" in (kotDoc?.payload.data ?? {}), false);
  });

  it("upserts duplicate dedupeKey instead of spamming duplicate archive entries", () => {
    const first = createArchivedPrintDoc(
      {
        kind: "kot",
        refNo: "KOT-1",
        dedupeKey: "KOT-1",
        subjectName: "طاولة 2",
        date: "2026-12-27",
        companyName: "مطعم",
        payload: {
          kind: "kot",
          data: { ticketNo: "KOT-1", date: "2026-12-27", timestamp: "12:00", channelAndRef: "طاولة 2", note: "", items: [{ name: "شاورما", unit: "حبة", quantity: 1 }] },
        },
      },
      [],
    ).docs;
    const second = createArchivedPrintDoc(
      {
        kind: "kot",
        refNo: "KOT-1",
        dedupeKey: "KOT-1",
        subjectName: "طاولة 2",
        date: "2026-12-27",
        companyName: "مطعم",
        payload: {
          kind: "kot",
          data: { ticketNo: "KOT-1", date: "2026-12-27", timestamp: "12:01", channelAndRef: "طاولة 2", note: "زيادة ثوم", items: [{ name: "شاورما", unit: "حبة", quantity: 2 }] },
        },
      },
      first,
    ).docs;

    assert.equal(second.length, 1);
    assert.equal(second[0].payload.kind, "kot");
    if (second[0].payload.kind === "kot") {
      assert.equal(second[0].payload.data.note, "زيادة ثوم");
    }
  });

  it("tracks reprint count, filters across payload text, removes entries, and caps size", () => {
    const { docs, doc } = createArchivedPrintDoc(
      {
        kind: "rx",
        subjectName: "سالم",
        date: "2026-12-27",
        companyName: "عيادة",
        payload: {
          kind: "rx",
          data: { patientName: "سالم", doctorName: "د. عادل", notes: "", items: [{ drug: "باراسيتامول", dose: "عند اللزوم" }] },
        },
      },
      [],
    );
    const reprinted = markDocReprinted(docs, doc.id, "2026-12-27T10:30:00Z");
    assert.equal(reprinted[0].reprintCount, 1);
    assert.equal(reprinted[0].lastReprintedAt, "2026-12-27T10:30:00Z");

    assert.equal(filterArchivedPrintDocs(reprinted, { kinds: ["rx", "lab"], query: "باراسيتامول" }).length, 1);
    assert.equal(filterArchivedPrintDocs(reprinted, { kinds: ["kot"] }).length, 0);
    assert.equal(removeArchivedPrintDoc(reprinted, doc.id).length, 0);

    let capped = reprinted;
    for (let i = 0; i < PRINT_ARCHIVE_MAX_ITEMS + 20; i++) {
      capped = createArchivedPrintDoc(
        {
          kind: "lab",
          subjectName: `مريض ${i}`,
          date: "2026-12-27",
          companyName: "مختبر",
          payload: {
            kind: "lab",
            data: { patientName: `مريض ${i}`, phone: "", doctorName: "—", tests: [{ name: "CBC", result: "OK", refRange: "—", flag: "طبيعي" }] },
          },
        },
        capped,
      ).docs;
    }
    assert.equal(capped.length, PRINT_ARCHIVE_MAX_ITEMS);
  });
});
