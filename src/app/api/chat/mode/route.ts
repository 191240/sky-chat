import { NextResponse } from 'next/server';
import { isLlmEnabled } from '@/lib/llm';

export async function GET() {
  return NextResponse.json({ mode: isLlmEnabled() ? 'llm' : 'mock' });
}
