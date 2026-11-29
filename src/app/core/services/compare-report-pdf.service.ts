import { Injectable } from '@angular/core';
import { Property } from '../models/property.model';
import { SpecImpact } from './compare.service';

export interface CompareReportPayload {
  projects: Property[];
  factRows: {
    label: string;
    values: string[];
    impacts: SpecImpact[];
    impactLabels: string[];
  }[];
  unitDetails: {
    facingFilter: string;
    sizes: number[];
    areas: string[];
    prices: string[];
    impacts: SpecImpact[];
  };
  amenities: {
    totals: string[];
    openSpaces: string[];
    lists: string[];
  };
  connectivityRows: {
    label: string;
    values: string[];
  }[];
  developerRows: {
    label: string;
    values: string[];
  }[];
}

interface BrandLogoAssets {
  headerLogo: string | null;
  watermarkLogo: string | null;
}

@Injectable({
  providedIn: 'root'
})
export class CompareReportPdfService {
  private cachedLogos: BrandLogoAssets | null = null;

  /**
   * Generates and downloads an A4 PDF comparison report watermarked with the Find a Plot logo on every page.
   */
  async downloadComparisonPdf(payload: CompareReportPayload): Promise<void> {
    if (!payload.projects || payload.projects.length === 0) {
      return;
    }

    const { jsPDF } = await import('jspdf');
    const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
    const logos = await this.loadBrandLogoAssets();

    const pageW = 210;
    const pageH = 297;
    const margin = 14;
    const contentW = pageW - margin * 2;
    const maxY = pageH - 18;
    const projCount = Math.min(3, payload.projects.length);
    const labelColW = 40;
    const projColW = (contentW - labelColW) / projCount;

    const cleanPdfText = (txt: string | undefined | null): string => {
      if (!txt) return '—';
      return String(txt)
        .replace(/₹/g, 'Rs. ')
        .replace(/•/g, '-')
        .replace(/–|—/g, '-')
        .replace(/[^\x20-\x7E\n]/g, '')
        .trim() || '-';
    };

    const stampPageFrame = () => {
      // Diagonal centered Find a Plot logo watermark
      if (logos.watermarkLogo) {
        doc.addImage(logos.watermarkLogo, 'PNG', (pageW - 140) / 2, (pageH - 105) / 2, 140, 105, undefined, 'FAST');
      } else {
        doc.setTextColor(235, 228, 218);
        doc.setFont('helvetica', 'bold');
        doc.setFontSize(42);
        doc.text('FIND A PLOT', pageW / 2, pageH / 2, { align: 'center', angle: 30 });
      }

      // Top gold accent strip
      doc.setFillColor(201, 162, 63);
      doc.rect(0, 0, pageW, 2.2, 'F');

      // Bottom footer bar
      doc.setDrawColor(230, 221, 210);
      doc.setLineWidth(0.3);
      doc.line(margin, pageH - 13, pageW - margin, pageH - 13);

      doc.setFont('helvetica', 'normal');
      doc.setFontSize(8);
      doc.setTextColor(110, 95, 82);
      doc.text('Find a Plot - Verified Plot Registry  |  Concierge: +91 94861 40936', margin, pageH - 8);
    };

    stampPageFrame();

    // PAGE 1 BRANDED HEADER
    let cursorY = 11;
    if (logos.headerLogo) {
      doc.addImage(logos.headerLogo, 'PNG', margin, cursorY, 26, 17.6, undefined, 'FAST');
    }

    const titleX = logos.headerLogo ? margin + 31 : margin;
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.5);
    doc.setTextColor(138, 99, 20);
    doc.text('COMPARE PROJECTS REPORT', titleX, cursorY + 4.5);

    const projectTitles = payload.projects
      .slice(0, 3)
      .map((p, i) => cleanPdfText(p.projectName || p.title || `Project ${i + 1}`))
      .join('  vs  ');

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(13.5);
    doc.setTextColor(0, 0, 0);
    const wrappedTitle = doc.splitTextToSize(projectTitles, pageW - margin - titleX);
    doc.text(wrappedTitle, titleX, cursorY + 10.5);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8);
    doc.setTextColor(85, 85, 85);
    const dateStr = new Date().toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' });
    doc.text(`Generated on ${dateStr}  |  Watermarked Official Comparison`, titleX, cursorY + 11.5 + wrappedTitle.length * 4.5);

    cursorY = Math.max(cursorY + 21, cursorY + 14 + wrappedTitle.length * 4.5);
    doc.setDrawColor(221, 214, 208);
    doc.setLineWidth(0.4);
    doc.line(margin, cursorY, pageW - margin, cursorY);
    cursorY += 7;

    const ensureSpace = (neededMm: number) => {
      if (cursorY + neededMm > maxY) {
        doc.addPage();
        stampPageFrame();
        cursorY = 14;
      }
    };

    const drawSectionTitle = (eyebrow: string, heading: string) => {
      ensureSpace(18);
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(7.5);
      doc.setTextColor(138, 99, 20);
      doc.text(eyebrow.toUpperCase(), margin, cursorY);
      cursorY += 4.5;

      doc.setFont('helvetica', 'bold');
      doc.setFontSize(12);
      doc.setTextColor(0, 0, 0);
      doc.text(cleanPdfText(heading), margin, cursorY);
      cursorY += 4;
    };

    const drawTableHeader = (firstColTitle: string) => {
      ensureSpace(10);
      doc.setFillColor(250, 246, 238);
      doc.rect(margin, cursorY, contentW, 8, 'F');
      doc.setDrawColor(221, 214, 208);
      doc.line(margin, cursorY, pageW - margin, cursorY);
      doc.line(margin, cursorY + 8, pageW - margin, cursorY + 8);

      doc.setFont('helvetica', 'bold');
      doc.setFontSize(8.5);
      doc.setTextColor(0, 0, 0);
      doc.text(cleanPdfText(firstColTitle), margin + 2.5, cursorY + 5.3);

      for (let i = 0; i < projCount; i++) {
        const p = payload.projects[i];
        const name = cleanPdfText(p.projectName || p.title || `Project ${i + 1}`);
        const short = name.length > 26 ? name.slice(0, 24) + '...' : name;
        doc.text(short, margin + labelColW + i * projColW + 2.5, cursorY + 5.3);
      }
      cursorY += 8;
    };

    const drawTableRow = (
      label: string,
      values: string[],
      impacts?: SpecImpact[],
      subNotes?: string[]
    ) => {
      doc.setFontSize(8.2);
      const labelLines = doc.splitTextToSize(cleanPdfText(label), labelColW - 4);
      const colLines: string[][] = [];
      let maxLines = labelLines.length;

      for (let i = 0; i < projCount; i++) {
        const raw = cleanPdfText(values[i]);
        const note = subNotes?.[i] ? `\n(${cleanPdfText(subNotes[i])})` : '';
        const lines = doc.splitTextToSize(raw + note, projColW - 5);
        colLines.push(lines);
        if (lines.length > maxLines) maxLines = lines.length;
      }

      const rowH = Math.max(8.5, maxLines * 4.1 + 4);
      ensureSpace(rowH);

      // Cell impact backgrounds
      for (let i = 0; i < projCount; i++) {
        const imp = impacts?.[i] ?? 'neutral';
        const cellX = margin + labelColW + i * projColW;
        if (imp === 'best') {
          doc.setFillColor(240, 253, 244);
          doc.rect(cellX, cursorY, projColW, rowH, 'F');
          doc.setFillColor(34, 197, 94);
          doc.rect(cellX, cursorY, 0.9, rowH, 'F');
        } else if (imp === 'warn') {
          doc.setFillColor(254, 242, 242);
          doc.rect(cellX, cursorY, projColW, rowH, 'F');
          doc.setFillColor(239, 68, 68);
          doc.rect(cellX, cursorY, 0.9, rowH, 'F');
        } else if (imp === 'diff') {
          doc.setFillColor(255, 251, 235);
          doc.rect(cellX, cursorY, projColW, rowH, 'F');
        }
      }

      // Row hairline
      doc.setDrawColor(236, 230, 223);
      doc.setLineWidth(0.25);
      doc.line(margin, cursorY + rowH, pageW - margin, cursorY + rowH);

      // Label text
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(8.2);
      doc.setTextColor(0, 0, 0);
      doc.text(labelLines, margin + 2.5, cursorY + 5);

      // Value text
      for (let i = 0; i < projCount; i++) {
        const imp = impacts?.[i] ?? 'neutral';
        if (imp === 'best') doc.setTextColor(21, 128, 61);
        else if (imp === 'warn') doc.setTextColor(185, 28, 28);
        else doc.setTextColor(25, 25, 25);

        doc.setFont('helvetica', imp === 'best' || imp === 'warn' ? 'bold' : 'normal');
        doc.text(colLines[i], margin + labelColW + i * projColW + 2.8, cursorY + 5);
      }

      cursorY += rowH;
    };

    // 1. FACTS IN ONE PLACE
    drawSectionTitle('OVERVIEW MATRIX', 'Facts In One Place');
    drawTableHeader('Fact');
    for (const row of payload.factRows) {
      drawTableRow(row.label, row.values, row.impacts, row.impactLabels);
    }
    cursorY += 7;

    // 2. UNIT DETAILS
    drawSectionTitle(`PLOT CONFIGURATIONS (FACING: ${payload.unitDetails.facingFilter.toUpperCase()})`, 'Unit Details');
    drawTableHeader('Unit Spec');
    drawTableRow('Floor Plan', payload.unitDetails.sizes.map(s => `${s.toLocaleString('en-IN')} sq.ft`));
    drawTableRow('Area', payload.unitDetails.areas);
    drawTableRow('Price (Selected Size)', payload.unitDetails.prices, payload.unitDetails.impacts);
    cursorY += 7;

    // 3. AMENITIES
    drawSectionTitle('INFRASTRUCTURE & LIFESTYLE', 'Amenities');
    drawTableHeader('Feature');
    drawTableRow('Total', payload.amenities.totals);
    drawTableRow('Open Space', payload.amenities.openSpaces);
    drawTableRow('Amenities', payload.amenities.lists);
    cursorY += 7;

    // 4. LOCATION, CONNECTIVITY & NEIGHBOURHOOD
    drawSectionTitle('SURROUNDINGS & ACCESS', 'Location, Connectivity & Neighbourhood');
    drawTableHeader('Landmark / Access');
    for (const row of payload.connectivityRows) {
      drawTableRow(row.label, row.values);
    }
    cursorY += 7;

    // 5. ABOUT DEVELOPER
    drawSectionTitle('PROMOTER TRACK RECORD', 'About Developer');
    drawTableHeader('Credential');
    for (const row of payload.developerRows) {
      drawTableRow(row.label, row.values);
    }

    // Stamp Page X of Y on all pages
    const totalPages = doc.getNumberOfPages();
    for (let p = 1; p <= totalPages; p++) {
      doc.setPage(p);
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(8);
      doc.setTextColor(110, 95, 82);
      doc.text(`Page ${p} of ${totalPages}`, pageW - margin, pageH - 8, { align: 'right' });
    }

    const slug = payload.projects
      .slice(0, 3)
      .map(p => (p.projectName || p.title || 'Project').replace(/[^a-zA-Z0-9]+/g, '-').replace(/^-|-$/g, ''))
      .join('-vs-');
    doc.save(`FindAPlot-Compare-${slug || 'Report'}.pdf`);
  }

  private async loadBrandLogoAssets(): Promise<BrandLogoAssets> {
    if (this.cachedLogos) return this.cachedLogos;
    if (typeof window === 'undefined' || typeof document === 'undefined') {
      return { headerLogo: null, watermarkLogo: null };
    }

    try {
      const resp = await fetch('logo.svg');
      const svgText = await resp.text();
      const b64Match = svgText.match(/data:image\/png;base64,([^"']+)/i);
      const imgSrc = b64Match
        ? `data:image/png;base64,${b64Match[1]}`
        : `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svgText)}`;

      const img = await new Promise<HTMLImageElement>((resolve, reject) => {
        const image = new Image();
        image.onload = () => resolve(image);
        image.onerror = reject;
        image.src = imgSrc;
      });

      // Crisp header logo
      const hCanvas = document.createElement('canvas');
      hCanvas.width = 343;
      hCanvas.height = 232;
      const hCtx = hCanvas.getContext('2d');
      let headerLogo: string | null = null;
      if (hCtx) {
        hCtx.drawImage(img, 0, 0, 343, 232);
        headerLogo = hCanvas.toDataURL('image/png');
      }

      // Diagonal semi-transparent watermark canvas
      const wCanvas = document.createElement('canvas');
      wCanvas.width = 800;
      wCanvas.height = 600;
      const wCtx = wCanvas.getContext('2d');
      let watermarkLogo: string | null = null;
      if (wCtx) {
        wCtx.translate(400, 300);
        wCtx.rotate((-28 * Math.PI) / 180);
        wCtx.globalAlpha = 0.085;
        wCtx.drawImage(img, -230, -155, 460, 310);
        watermarkLogo = wCanvas.toDataURL('image/png');
      }

      this.cachedLogos = { headerLogo, watermarkLogo };
      return this.cachedLogos;
    } catch {
      return { headerLogo: null, watermarkLogo: null };
    }
  }
}
