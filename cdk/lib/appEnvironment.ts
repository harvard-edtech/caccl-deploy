import {
  aws_ecs as ecs,
  aws_secretsmanager as secretsmanager,
  Stack,
} from 'aws-cdk-lib';
import { Construct } from 'constructs';

export interface CacclAppEnvironmentProps {
  envVars: { [key: string]: string };
}

export class CacclAppEnvironment extends Construct {
  env: { [key: string]: string };

  secrets: { [key: string]: ecs.Secret };

  constructor(scope: Construct, id: string, props: CacclAppEnvironmentProps) {
    super(scope, id);

    this.env = {
      PORT: '8080',
      NODE_ENV: 'production',
    };

    this.secrets = {};
    Object.entries(props.envVars).forEach(([name, value]) => {
      if (value.toString().toLowerCase().startsWith('arn:aws:secretsmanager')) {
        const varSecret = secretsmanager.Secret.fromSecretCompleteArn(
          this,
          `${name}SecretArn`,
          value,
        );
        this.secrets[name] = ecs.Secret.fromSecretsManager(varSecret);
      } else {
        this.env[name] = value;
      }
    });
  }

  public addEnvironmentVar(k: string, v: string): void {
    this.env[k] = v;
  }

  public addSecret(k: string, secret: ecs.Secret): void {
    this.secrets[k] = secret;
  }

  public has(k: string): boolean {
    return k in this.env || k in this.secrets;
  }

  /**
   * Give the app a fixed session secret and cookie name, unless the deploy
   * config already sets them. Apps built on CACCL otherwise generate random
   * ones at startup, which logs all users out on every restart and deploy.
   * The secret is generated once, when the stack first gets it, and stays the
   * same on later deploys.
   */
  public addSessionDefaults(): void {
    const { stackName } = Stack.of(this);

    if (!this.has('SESSION_SECRET')) {
      const sessionSecret = new secretsmanager.Secret(this, 'SessionSecret', {
        description: `express session secret for ${stackName}`,
        generateSecretString: {
          passwordLength: 64,
          excludePunctuation: true,
        },
      });
      this.addSecret(
        'SESSION_SECRET',
        ecs.Secret.fromSecretsManager(sessionSecret),
      );
    }

    if (!this.has('COOKIE_NAME')) {
      // cookie names can't contain spaces or separators like ()<>@,;:\"/[]?={}
      this.addEnvironmentVar(
        'COOKIE_NAME',
        `${stackName.replace(/[^A-Za-z0-9_-]/g, '')}-session`,
      );
    }
  }
}
