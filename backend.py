from fastapi import FastAPI
from pydantic import BaseModel
from dotenv import load_dotenv
load_dotenv()

from google.adk.runners import InMemoryRunner
from agents.orchestrator_agent import orchestrator_agent
from google.genai import types
from fastapi.middleware.cors import CORSMiddleware


app = FastAPI()
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)
runner = InMemoryRunner(agent=orchestrator_agent)

runner.session_service.create_session_sync(
    app_name=runner.app_name,
    user_id="user",
    session_id="s1"
)

class Query(BaseModel):
    text: str


@app.post("/chat")
def chat(q: Query):

    message = types.Content(
        role="user",
        parts=[types.Part(text=q.text)]
    )

    result = None

    for event in runner.run(
        user_id="user",
        session_id="s1",
        new_message=message
    ):

        # Buscar la respuesta de la herramienta
        if event.content:
            for part in event.content.parts:
                if part.function_response:
                    response = part.function_response.response

                    if (
                        isinstance(response, dict)
                        and "motor" in response
                    ):
                        result = response
                        break

        if result:
            break

    return result