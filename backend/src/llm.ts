import OpenAI from "openai";

const openai = new OpenAI({
  apiKey: process.env.OPENAI_API_KEY,
});

export async function generatePersonalizedAdvice(
  riskScore: number,
  breakdown: any,
  features: Record<string, any>
) {
  const prompt = `
You are a certified preventive-care assistant.
The user is ${features.age} years old, BMI ${features.bmi}, ${features.smoker ? "a smoker" : "non-smoker"}, sleeps ${features.sleep_hours || 7}h, exercises ${features.exercise_mins || 0} mins/week.
Predicted risk score: ${riskScore}.
Breakdown: ${JSON.stringify(breakdown)}.

Write 3 short personalized preventive actions
focusing on HEART, STROKE, and LIFESTYLE diseases.
Keep it under 80 words, friendly and motivating.
`;

  const resp = await openai.chat.completions.create({
    model: process.env.OPENAI_MODEL || "gpt-4o-mini",
    messages: [
      { role: "system", content: "You are a concise, motivating health coach." },
      { role: "user", content: prompt },
    ],
    temperature: 0.6,
  });

  return resp.choices[0].message?.content || "Stay healthy!";
}
