/**
 * @file apps/web/src/features/diagrams/compilers/index.ts
 * @description Central Compiler Dispatcher routing requests across all 39 visual diagram types.
 */

import {
  DiagramAudience,
  DiagramDetailLevel,
  DiagramSizePreset,
  DiagramTheme,
  DiagramType,
} from '../types';
import { escXml, getCompilerContext } from './common';
export { escXml };
import {
  compileBarChart,
  compileLineChart,
  compilePieDonutChart,
  compileRadarPolarChart,
  compileSankeyChart,
  compileScatterBubbleChart,
  compileTreemapChart,
} from './chartCompilers';
import { compileArchitectureTopology } from './topologyCompilers';
import {
  compileFlowchartState,
  compileLoopFlywheel,
  compileSequenceDiagram,
  compileTimelineGantt,
} from './flowCompilers';
import { compileDataFlowPipeline, compileDataModelSchema } from './modelCompilers';
import {
  compileFishboneDiagram,
  compileKanbanBoard,
  compileQuadrantMatrix,
  compileVennPyramid,
} from './strategicCompilers';

export interface CompileDiagramRequest {
  type?: string;
  title: string;
  prompt: string;
  theme?: DiagramTheme;
  size?: DiagramSizePreset;
  detail?: DiagramDetailLevel;
  audience?: DiagramAudience;
}

export function compileEditorialDiagram(req: CompileDiagramRequest): string {
  let reqType: string = (req.type || '').toLowerCase().trim();

  // Semantic diagram type inference: if type is missing or defaulted to architecture,
  // inspect the title and prompt to route to the correct visual family
  if (!reqType || reqType === 'architecture' || reqType === 'high-level') {
    const combined = `${req.title} ${req.prompt}`.toLowerCase();
    if (
      /\b(?:sales|revenue|units|deliveries|volume|profit|earnings|market\s*share|ranking|top\s*\d+|benchmark|console|turnover)\b/i.test(
        combined
      )
    ) {
      reqType = 'bar';
    } else if (/\b(?:percentage|share|proportion|pie|donut|breakdown\s*of)\b/i.test(combined)) {
      reqType = 'pie';
    } else if (
      /\b(?:over\s*time|trend|history|historical|growth\s*rate|trajectory|monthly|annual)\b/i.test(
        combined
      )
    ) {
      reqType = 'line';
    } else if (
      /\b(?:steps?|workflow|how\s*it\s*works|process|decision|user\s*flow|algorithm)\b/i.test(
        combined
      )
    ) {
      reqType = 'flowchart';
    } else if (/\b(?:timeline|roadmap|chronology|milestone|schedule)\b/i.test(combined)) {
      reqType = 'timeline';
    } else if (
      /\b(?:er\s*diagram|database\s*schema|entity\s*relation|tables\s*schema)\b/i.test(combined)
    ) {
      reqType = 'er';
    } else if (
      /\b(?:sequence\s*diagram|protocol\s*trace|api\s*flow|request\s*response)\b/i.test(combined)
    ) {
      reqType = 'sequence';
    } else {
      reqType = 'architecture';
    }
  }

  const ctx = getCompilerContext(req.title, {
    theme: req.theme,
    size: req.size,
    detail: req.detail,
    audience: req.audience,
  });

  switch (reqType) {
    // 1. Quantitative Charts Family
    case 'pie':
      return compilePieDonutChart(req.prompt, ctx, false);
    case 'donut':
      return compilePieDonutChart(req.prompt, ctx, true);
    case 'bar':
      return compileBarChart(req.prompt, ctx, false);
    case 'line':
      return compileLineChart(req.prompt, ctx);
    case 'scatter':
      return compileScatterBubbleChart(req.prompt, ctx, false);
    case 'treemap':
      return compileTreemapChart(req.prompt, ctx);
    case 'radar':
      return compileRadarPolarChart(req.prompt, ctx, false);
    case 'polar':
      return compileRadarPolarChart(req.prompt, ctx, true);
    case 'sankey':
      return compileSankeyChart(req.prompt, ctx);

    // 2. Topology Family
    case 'architecture':
    case 'high-level':
    case 'deployment':
    case 'dependency':
    case 'layers':
    case 'medallion':
    case 'it-state':
      return compileArchitectureTopology(req.prompt, ctx, reqType as any);

    // 3. Flow & Lifecycle Family
    case 'sequence':
      return compileSequenceDiagram(req.prompt, ctx);
    case 'flowchart':
      return compileFlowchartState(req.prompt, ctx, false);
    case 'state':
      return compileFlowchartState(req.prompt, ctx, true);
    case 'timeline':
      return compileTimelineGantt(req.prompt, ctx, false);
    case 'gantt':
      return compileTimelineGantt(req.prompt, ctx, true);
    case 'loop':
      return compileLoopFlywheel(req.prompt, ctx);
    case 'swimlane':
    case 'process':
      return compileDataFlowPipeline(req.prompt, ctx);

    // 4. Data Models & Schemas
    case 'er':
      return compileDataModelSchema(req.prompt, ctx, false);
    case 'db-schema':
      return compileDataModelSchema(req.prompt, ctx, true);
    case 'data-flow':
    case 'dp-integration':
    case 'dp-security-matrix':
      return compileDataFlowPipeline(req.prompt, ctx);

    // 5. Strategic Frameworks
    case 'quadrant':
      return compileQuadrantMatrix(req.prompt, ctx);
    case 'kanban':
      return compileKanbanBoard(req.prompt, ctx);
    case 'fishbone':
      return compileFishboneDiagram(req.prompt, ctx);
    case 'venn':
      return compileVennPyramid(req.prompt, ctx, false);
    case 'pyramid':
      return compileVennPyramid(req.prompt, ctx, true);
    case 'journey':
    case 'story-map':
    case 'wardley':
      return compileQuadrantMatrix(req.prompt, ctx);

    // Default Fallback: Topology Architecture
    default:
      return compileArchitectureTopology(req.prompt, ctx, 'architecture');
  }
}
