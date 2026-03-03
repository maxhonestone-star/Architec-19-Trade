import express from "express";
import { createServer as createViteServer } from "vite";
import yahooFinance from "yahoo-finance2";
import { GoogleGenAI } from "@google/genai";

async function startServer() {
  const app = express();
  const PORT = 3000;

  app.use(express.json());

  // API routes FIRST
  app.get("/api/health", (req, res) => {
    res.json({ status: "ok" });
  });

  // Fetch historical data for chart
  app.get("/api/stock/:symbol/history", async (req, res) => {
    try {
      const { symbol } = req.params;
      const { interval = "1d", range = "1mo" } = req.query;
      
      const queryOptions = {
        period1: getPeriod1(range as string),
        interval: interval as any,
      };

      // Add a timeout to the yahoo finance call
      const resultPromise = yahooFinance.chart(symbol, queryOptions);
      const timeoutPromise = new Promise((_, reject) => 
        setTimeout(() => reject(new Error("Yahoo Finance API timeout")), 5000)
      );
      
      const result: any = await Promise.race([resultPromise, timeoutPromise]);
      
      const formattedData = result.quotes.map((q: any) => ({
        date: q.date.toISOString(),
        open: q.open,
        high: q.high,
        low: q.low,
        close: q.close,
        volume: q.volume,
      }));

      res.json(formattedData);
    } catch (error: any) {
      console.error("Error fetching stock history, using fallback data:", error);
      // Fallback mock data so UI doesn't break
      const mockData = generateMockHistory();
      res.json(mockData);
    }
  });

  // Fetch current quote
  app.get("/api/stock/:symbol/quote", async (req, res) => {
    try {
      const { symbol } = req.params;
      
      const resultPromise = yahooFinance.quote(symbol);
      const timeoutPromise = new Promise((_, reject) => 
        setTimeout(() => reject(new Error("Yahoo Finance API timeout")), 5000)
      );
      
      const quote: any = await Promise.race([resultPromise, timeoutPromise]);
      res.json(quote);
    } catch (error: any) {
      console.error("Error fetching stock quote, using fallback data:", error);
      // Fallback mock data
      res.json({
        shortName: req.params.symbol.toUpperCase() + " (Mock Data)",
        exchange: "NASDAQ",
        regularMarketPrice: 150.25 + (Math.random() * 5 - 2.5),
        regularMarketChange: 2.50 + (Math.random() * 2 - 1),
        regularMarketChangePercent: 1.69 + (Math.random() * 1 - 0.5),
      });
    }
  });

  // AI Chatbot endpoint
  app.post("/api/chat", async (req, res) => {
    try {
      const { message, context } = req.body;
      const apiKey = process.env.GEMINI_API_KEY;
      
      if (!apiKey) {
        return res.status(500).json({ error: "GEMINI_API_KEY is missing" });
      }

      const ai = new GoogleGenAI({ apiKey });
      
      const systemInstruction = `You are a highly advanced AI Trading Assistant (ARCHITECT-OMNI-9000). 
      You provide precise, accurate, and actionable trading insights. 
      The user is asking about the stock market. 
      Current context: ${JSON.stringify(context)}
      
      Always provide a clear analysis, potential entry points, stop loss, and take profit targets. 
      Keep your response concise, professional, and formatted in Markdown.
      Disclaimer: Always remind the user that trading carries risk and your analysis is not financial advice.`;

      const response = await ai.models.generateContent({
        model: "gemini-3-flash-preview",
        contents: message,
        config: {
          systemInstruction,
          temperature: 0.2,
        },
      });

      res.json({ text: response.text });
    } catch (error: any) {
      console.error("Error in AI chat:", error);
      res.status(500).json({ error: error.message });
    }
  });

  // Vite middleware for development
  if (process.env.NODE_ENV !== "production") {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "spa",
    });
    app.use(vite.middlewares);
  } else {
    app.use(express.static("dist"));
  }

  app.listen(PORT, "0.0.0.0", () => {
    console.log(\`Server running on http://localhost:\${PORT}\`);
  });
}

function getPeriod1(range: string): string {
  const date = new Date();
  switch (range) {
    case "1d": date.setDate(date.getDate() - 1); break;
    case "5d": date.setDate(date.getDate() - 5); break;
    case "1mo": date.setMonth(date.getMonth() - 1); break;
    case "3mo": date.setMonth(date.getMonth() - 3); break;
    case "6mo": date.setMonth(date.getMonth() - 6); break;
    case "1y": date.setFullYear(date.getFullYear() - 1); break;
    case "5y": date.setFullYear(date.getFullYear() - 5); break;
    default: date.setMonth(date.getMonth() - 1);
  }
  return date.toISOString().split('T')[0];
}

function generateMockHistory() {
  const data = [];
  let currentPrice = 140;
  const now = new Date();
  
  for (let i = 30; i >= 0; i--) {
    const date = new Date(now);
    date.setDate(date.getDate() - i);
    
    // Random walk
    const change = (Math.random() - 0.45) * 5;
    currentPrice += change;
    
    data.push({
      date: date.toISOString(),
      open: currentPrice - (Math.random() * 2),
      high: currentPrice + (Math.random() * 3),
      low: currentPrice - (Math.random() * 3),
      close: currentPrice,
      volume: Math.floor(Math.random() * 10000000) + 5000000,
    });
  }
  return data;
}

startServer();
