/**
 * Sales Opportunity Qualifier - Exercise
 *
 * TODO: Build a multi-agent system that uses specialized subagents
 * for comprehensive sales qualification.
 *
 * Learning objectives:
 * - Define programmatic subagents with AgentDefinition
 * - Implement async generator input mode (streaming pattern)
 * - Use model strings ('sonnet', 'haiku') for agent configuration
 * - Coordinate subagents with the Task tool
 * - Handle structured output from multi-agent workflows
 */

import "dotenv/config";
import { z } from "zod";
import { zodToJsonSchema } from "zod-to-json-schema";
import { query, AgentDefinition } from "@anthropic-ai/claude-agent-sdk";

// -----------------------------------------------------------------------------
// Exported Types (provided - no changes needed)
// -----------------------------------------------------------------------------

export const SalesBriefingSchema = z.object({
  companyProfile: z.object({
    name: z.string(),
    industry: z.string(),
    employeeCount: z.number(),
    estimatedRevenue: z.string(),
    techStack: z.array(z.string()),
    recentNews: z.array(z.string()),
  }),
  competitiveAnalysis: z.object({
    currentSolution: z.string(),
    ourAdvantages: z.array(z.string()),
    theirConcerns: z.array(z.string()),
  }),
  qualification: z.object({
    budget: z.object({
      hasBudget: z.boolean(),
      estimatedBudget: z.number(),
    }),
    authority: z.object({
      contactIsDecisionMaker: z.boolean(),
      decisionMakers: z.array(z.string()),
    }),
    need: z.object({
      painPoints: z.array(z.string()),
      urgency: z.enum(["high", "medium", "low"]),
    }),
    timeline: z.string(),
    dealSize: z.number(),
    winProbability: z.number().min(0).max(100),
  }),
  recommendation: z.enum(["Pursue", "Nurture", "Disqualify"]),
  talkingPoints: z.array(z.string()),
});

export type SalesBriefing = z.infer<typeof SalesBriefingSchema>;

export const SalesBriefingJSONSchema = zodToJsonSchema(SalesBriefingSchema, {
  $refStrategy: "root",
});

// -----------------------------------------------------------------------------
// TODO 1: Implement async generator input mode
// -----------------------------------------------------------------------------

async function* generateMessages(userMessage: string) {
  yield {
    type: "user",
    message: {
      role: "user",
      content: userMessage,
    },
    parent_tool_use_id: undefined,
    session_id: undefined,
  };
}

// -----------------------------------------------------------------------------
// TODO 2: Define Subagent Definitions
// -----------------------------------------------------------------------------

const subagents: Record<string, AgentDefinition> = {
  "company-researcher": {
    description: "Research specialist that gathers company intelligence",
    prompt: `Research the prospect company and gather:
- Company size and estimated employee count
- Industry and market position
- Technology stack and products used
- Recent company news and announcements
- Estimated revenue and business growth indicators

Return concise findings suitable for sales qualification.`,
    tools: ["WebSearch"],
    model: "sonnet",
  },

  "competitive-analyzer": {
    description: "Analyst that compares prospect's solution to ours",
    prompt: `Analyze the company's likely current solution and competitive environment.

Identify:
- Current solution or vendor likely being used
- Strengths and weaknesses of that approach
- Advantages our solution could provide
- Risks, objections, and concerns likely to arise

Produce actionable sales insights.`,
    tools: [],
    model: "haiku",
  },

  "qualification-scorer": {
    description:
      "Scorer that assesses BANT criteria and deal probability",
    prompt: `Evaluate the opportunity using BANT.

Assess:
- Budget availability and estimate
- Authority and decision makers
- Business need and urgency
- Timeline for purchase

Also estimate:
- Deal size
- Win probability percentage
- Overall qualification strength

Provide realistic sales qualification guidance.`,
    tools: [],
    model: "haiku",
  },
};

// -----------------------------------------------------------------------------
// Main Function
// -----------------------------------------------------------------------------

export interface ContactInfo {
  name: string;
  title: string;
  email: string;
}

export async function qualifyOpportunity(
  companyName: string,
  contactInfo: ContactInfo
): Promise<SalesBriefing> {
  const orchestratorPrompt = `You are a sales intelligence orchestrator coordinating specialized subagents.

You have access to three subagents via the Task tool:
- company-researcher: Gathers company intelligence
- competitive-analyzer: Analyzes competitive position
- qualification-scorer: Assesses BANT and calculates deal metrics

PROSPECT: ${companyName}
CONTACT: ${contactInfo.name}, ${contactInfo.title} (${contactInfo.email})

WORKFLOW:
1. Use company-researcher to research the company
2. Use competitive-analyzer to analyze their competitive position
3. Use qualification-scorer to assess BANT and calculate deal probability

After all agents complete, compile a comprehensive sales briefing with:
- Company profile
- Competitive analysis
- BANT qualification scores
- Deal size and win probability
- Recommendation (Pursue/Nurture/Disqualify)
- 3-4 talking points for the sales rep

Return the briefing as structured JSON.`;

  const result = query({
    prompt: generateMessages(orchestratorPrompt),
    allowedTools: ["Task"],
    agents: subagents,
    model: "sonnet",
    outputFormat: {
      type: "json_schema",
      schema: SalesBriefingJSONSchema,
    },
    maxTurns: 15,
  });

  for await (const message of result) {
    if (message.type === "assistant" && message.message?.content) {
      for (const block of message.message.content) {
        if (block.type === "tool_use" && block.name === "Task") {
          console.log(
            "[Task Invocation]",
            JSON.stringify(block.input, null, 2)
          );
        }
      }
    }

    if (
      message.type === "result" &&
      message.subtype === "success" &&
      message.structured_output
    ) {
      return SalesBriefingSchema.parse(message.structured_output);
    }
  }

  throw new Error("No structured output returned");
}
