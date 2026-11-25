export interface HandleMessageInput {
  readonly text: string
}

export interface HandleMessagePort {
  execute(input: HandleMessageInput): Promise<string>
}
